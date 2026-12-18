import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarcodeScannerModal } from '../../components/pos/BarcodeScannerModal';
import {
  Barcode,
  Camera,
  CheckCircle2,
  Download,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
  useToast,
} from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { exportInvoicePdf } from '../../utils/exportPdf';
import { formatCurrency } from '../../utils/formatters';

function createUuid() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
}

export default function POSPage() {
  const { organization, currentStore, currency } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [cartDiscount, setCartDiscount] = useState(0);
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => createUuid());

  const [scannerOpen, setScannerOpen] = useState(false);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ full_name: '', phone: '', email: '' });
  const [completedInvoice, setCompletedInvoice] = useState(null);
  const barcodeInputRef = useRef(null);

  const { data: catalog = { products: [], categories: [] } } = useQuery({
    queryKey: ['pos-catalog', organization?.id, currentStore?.id],
    enabled: Boolean(organization?.id && currentStore?.id),
    queryFn: async () => {
      const [prodRes, catRes] = await Promise.all([
        supabase
          .from('products')
          .select(`
            *,
            category:categories(id, name),
            variants:product_variants(*),
            inventory:inventory(store_id, variant_id, quantity)
          `)
          .eq('organization_id', organization.id)
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('categories')
          .select('id, name')
          .eq('organization_id', organization.id)
          .eq('is_active', true)
          .order('name'),
      ]);
      if (prodRes.error) throw prodRes.error;
      return {
        products: prodRes.data || [],
        categories: catRes.data || [],
      };
    },
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['pos-customers', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('customers')
        .select('id, full_name, phone')
        .eq('organization_id', organization.id)
        .eq('is_active', true)
        .order('full_name');
      return data || [];
    },
  });

  const itemsWithStock = useMemo(() => {
    return catalog.products.map((p) => {
      const storeInv = (p.inventory || []).filter((i) => i.store_id === currentStore?.id);
      const stock = storeInv.reduce((sum, i) => sum + Number(i.quantity || 0), 0);
      return { ...p, available_stock: stock };
    });
  }, [catalog.products, currentStore]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return itemsWithStock.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [itemsWithStock, search, selectedCategory]);

  const addToCart = (product, variant = null) => {
    const stock = variant
      ? Number(
          (product.inventory || []).find(
            (i) => i.store_id === currentStore?.id && i.variant_id === variant.id
          )?.quantity ?? product.available_stock
        )
      : product.available_stock;

    if (stock <= 0) {
      toast.warning('Out of stock', `${product.name} has 0 stock in ${currentStore?.name}`);
      return;
    }

    const key = variant ? `${product.id}:${variant.id}` : product.id;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        if (existing.quantity + 1 > stock) {
          toast.warning('Stock limit reached', `Only ${stock} units available.`);
          return prev;
        }
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          key,
          product_id: product.id,
          variant_id: variant?.id || null,
          name: variant ? `${product.name} (${variant.name})` : product.name,
          sku: variant?.sku || product.sku,
          unit_price: Number(variant?.selling_price ?? product.selling_price),
          tax_percentage: Number(product.tax_percentage || 0),
          discount_amount: 0,
          quantity: 1,
          max_stock: stock,
        },
      ];
    });
  };

  const handleBarcodeLookup = (code) => {
    const clean = code.trim().toLowerCase();
    if (!clean) return;

    for (const product of itemsWithStock) {
      if (
        (product.barcode && product.barcode.toLowerCase() === clean) ||
        product.sku.toLowerCase() === clean
      ) {
        addToCart(product);
        setSearch('');
        toast.info('Scanned', product.name);
        return;
      }

      const matchedVariant = (product.variants || []).find(
        (v) =>
          (v.barcode && v.barcode.toLowerCase() === clean) ||
          (v.sku && v.sku.toLowerCase() === clean)
      );
      if (matchedVariant) {
        addToCart(product, matchedVariant);
        setSearch('');
        toast.info('Scanned', `${product.name} (${matchedVariant.name})`);
        return;
      }
    }

    toast.warning('No match', `No product found with barcode/SKU "${code}"`);
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDiscounts = 0;
    let taxTotal = 0;
    cart.forEach((item) => {
      const lineGross = item.unit_price * item.quantity;
      const base = Math.max(0, lineGross - Number(item.discount_amount || 0));
      const tax = base * (item.tax_percentage / 100);
      subtotal += lineGross;
      itemDiscounts += Number(item.discount_amount || 0);
      taxTotal += tax;
    });
    const extraDisc = Math.max(0, Number(cartDiscount || 0));
    const grandTotal = Math.max(0, subtotal - itemDiscounts - extraDisc + taxTotal);
    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountTotal: Number((itemDiscounts + extraDisc).toFixed(2)),
      taxTotal: Number(taxTotal.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
    };
  }, [cart, cartDiscount]);

  const createCustomerMutation = useMutation({
    mutationFn: async () => {
      if (!newCustomer.full_name.trim() || !newCustomer.phone.trim()) {
        throw new Error('Name and phone are required');
      }
      const { data, error } = await supabase
        .from('customers')
        .insert({
          organization_id: organization.id,
          full_name: newCustomer.full_name.trim(),
          phone: newCustomer.phone.trim(),
          email: newCustomer.email.trim() || null,
        })
        .select('id, full_name, phone')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['pos-customers'] });
      setCustomerId(created.id);
      setNewCustomerOpen(false);
      setNewCustomer({ full_name: '', phone: '', email: '' });
      toast.success('Customer added');
    },
    onError: (err) => toast.error('Customer error', err.message),
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!currentStore?.id) throw new Error('Select a store first');
      if (cart.length === 0) throw new Error('Cart is empty');

      const paid =
        paidAmountInput === '' ? totals.grandTotal : Math.max(0, Number(paidAmountInput));

      const { data: res, error } = await supabase.rpc('create_pos_sale', {
        p_org_id: organization.id,
        p_store_id: currentStore.id,
        p_customer_id: customerId || null,
        p_payment_method: paymentMethod,
        p_paid_amount: paid,
        p_discount_amount: Number(cartDiscount || 0),
        p_notes: notes || null,
        p_idempotency_key: idempotencyKey,
        p_items: cart.map((c) => ({
          product_id: c.product_id,
          variant_id: c.variant_id,
          quantity: c.quantity,
          discount_amount: Number(c.discount_amount || 0),
        })),
      });

      if (error) throw error;

      // Load full invoice & items for receipt printing/PDF
      const [invRes, itemsRes] = await Promise.all([
        supabase.from('invoices').select('*').eq('id', res.invoice_id).single(),
        supabase.from('sale_items').select('*').eq('sale_id', res.sale_id),
      ]);

      return {
        invoice: invRes.data,
        items: itemsRes.data || [],
      };
    },
    onSuccess: (receipt) => {
      queryClient.invalidateQueries({ queryKey: ['pos-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-data'] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['unread-notifications'] });
      setCompletedInvoice(receipt);
      setCart([]);
      setCartDiscount(0);
      setPaidAmountInput('');
      setNotes('');
      setCustomerId('');
      setIdempotencyKey(createUuid());
      toast.success('Sale completed', `Invoice ${receipt.invoice?.invoice_number} generated.`);
    },
    onError: (err) => toast.error('Checkout failed', err.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">POS Billing</h1>
          <p className="text-xs text-[#64748B]">
            Active Counter: <span className="font-medium text-[#0F172A]">{currentStore?.name || '—'}</span>
          </p>
        </div>
        <Button variant="secondary" size="sm" icon={Camera} onClick={() => setScannerOpen(true)}>
          Camera Barcode Scan
        </Button>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Left: Search & Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <Card className="p-3.5">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={barcodeInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      e.preventDefault();
                      handleBarcodeLookup(search);
                    }
                  }}
                  placeholder="Search product name, SKU, or scan barcode and press Enter..."
                  className="w-full h-10 pl-9 pr-9 rounded-[10px] border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                />
                <Barcode className="h-4 w-4 text-[#94A3B8] absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="h-10 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-sm text-[#0F172A]"
              >
                <option value="all">All Categories</option>
                {catalog.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredProducts.map((product) => (
              <div
                key={product.id}
                onClick={() => {
                  if (!product.variants?.length) addToCart(product);
                }}
                className={`bg-white border border-[#E2E8F0] rounded-[12px] p-3 transition-all ${
                  product.available_stock > 0
                    ? 'hover:border-[#2563EB] hover:shadow-xs cursor-pointer'
                    : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-mono text-[#64748B] truncate">{product.sku}</span>
                  <Badge
                    tone={
                      product.available_stock <= 0
                        ? 'danger'
                        : product.available_stock <= product.min_stock
                        ? 'warning'
                        : 'success'
                    }
                  >
                    {product.available_stock}
                  </Badge>
                </div>
                <p className="mt-2 text-sm font-semibold text-[#0F172A] line-clamp-2 min-h-[40px]">
                  {product.name}
                </p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-sm font-bold text-[#2563EB]">
                    {formatCurrency(product.selling_price, currency)}
                  </span>
                  <span className="text-[11px] text-[#64748B]">Tax {product.tax_percentage}%</span>
                </div>

                {product.variants?.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[#E2E8F0] flex flex-wrap gap-1">
                    {product.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(product, v);
                        }}
                        className="px-2 py-0.5 text-[11px] rounded border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB] cursor-pointer"
                      >
                        {v.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {filteredProducts.length === 0 && (
              <div className="col-span-full py-12 text-center text-sm text-[#64748B] bg-white rounded-[12px] border border-[#E2E8F0]">
                No matching products in catalog.
              </div>
            )}
          </div>
        </div>

        {/* Right: Cart & Checkout */}
        <Card className="lg:col-span-5 xl:col-span-4 p-4 sticky top-20">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-[#2563EB]" />
              <h2 className="text-sm font-semibold text-[#0F172A]">Current Bill ({cart.length})</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs text-[#DC2626] hover:underline cursor-pointer"
              >
                Clear cart
              </button>
            )}
          </div>

          {/* Customer Selector */}
          <div className="py-3 border-b border-[#E2E8F0] flex items-end gap-2">
            <Select
              label="Customer"
              containerClassName="flex-1"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.phone})
                </option>
              ))}
            </Select>
            <Button
              variant="secondary"
              size="md"
              icon={UserPlus}
              onClick={() => setNewCustomerOpen(true)}
              title="Add new customer"
            />
          </div>

          {/* Cart Line Items */}
          <div className="max-h-64 overflow-y-auto divide-y divide-[#E2E8F0] my-2">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">
                Click a product or scan a barcode to add items.
              </p>
            ) : (
              cart.map((item) => (
                <div key={item.key} className="py-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F172A] truncate">{item.name}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {formatCurrency(item.unit_price, currency)} × {item.quantity}
                        {item.tax_percentage > 0 ? ` (+${item.tax_percentage}% tax)` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((c) => c.key !== item.key))}
                      className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-[#F8FAFC]">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev
                              .map((c) => (c.key === item.key ? { ...c, quantity: c.quantity - 1 } : c))
                              .filter((c) => c.quantity > 0)
                          )
                        }
                        className="p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2.5 text-xs font-semibold">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((c) =>
                              c.key === item.key && c.quantity + 1 <= c.max_stock
                                ? { ...c, quantity: c.quantity + 1 }
                                : c
                            )
                          )
                        }
                        className="p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {formatCurrency(
                        (item.unit_price * item.quantity - item.discount_amount) *
                          (1 + item.tax_percentage / 100),
                        currency
                      )}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals & Payment */}
          <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                label="Bill Discount"
                type="number"
                min="0"
                step="0.01"
                value={cartDiscount}
                onChange={(e) => setCartDiscount(e.target.value)}
              />
              <Select
                label="Payment Method"
                options={['Cash', 'UPI', 'Card', 'Bank Transfer', 'Other']}
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              />
            </div>

            <Input
              label="Amount Received (leave blank for full)"
              type="number"
              min="0"
              step="0.01"
              placeholder={String(totals.grandTotal)}
              value={paidAmountInput}
              onChange={(e) => setPaidAmountInput(e.target.value)}
            />

            <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5 text-xs">
              <div className="flex justify-between text-[#64748B]">
                <span>Subtotal</span>
                <span>{formatCurrency(totals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Discount</span>
                <span>-{formatCurrency(totals.discountTotal, currency)}</span>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Tax</span>
                <span>{formatCurrency(totals.taxTotal, currency)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#0F172A] pt-1.5 border-t border-[#E2E8F0]">
                <span>Grand Total</span>
                <span className="text-[#2563EB]">{formatCurrency(totals.grandTotal, currency)}</span>
              </div>
            </div>

            <Button
              size="lg"
              className="w-full"
              disabled={cart.length === 0}
              loading={checkoutMutation.isPending}
              onClick={() => checkoutMutation.mutate()}
            >
              Complete Sale & Generate Invoice
            </Button>
          </div>
        </Card>
      </div>

      {/* Camera Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          handleBarcodeLookup(code);
          setScannerOpen(false);
        }}
      />

      {/* Quick Add Customer Modal */}
      <Modal
        open={newCustomerOpen}
        onClose={() => setNewCustomerOpen(false)}
        title="Add New Customer"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewCustomerOpen(false)}>
              Cancel
            </Button>
            <Button loading={createCustomerMutation.isPending} onClick={() => createCustomerMutation.mutate()}>
              Save Customer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Full Name"
            required
            value={newCustomer.full_name}
            onChange={(e) => setNewCustomer({ ...newCustomer, full_name: e.target.value })}
          />
          <Input
            label="Phone Number"
            required
            value={newCustomer.phone}
            onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
          />
          <Input
            label="Email (Optional)"
            type="email"
            value={newCustomer.email}
            onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })}
          />
        </div>
      </Modal>

      {/* Invoice Receipt Modal */}
      <Modal
        open={Boolean(completedInvoice)}
        onClose={() => setCompletedInvoice(null)}
        title="Invoice Generated"
        size="md"
        footer={
          <>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
              Print
            </Button>
            <Button
              icon={Download}
              onClick={() =>
                exportInvoicePdf({
                  invoice: completedInvoice.invoice,
                  items: completedInvoice.items,
                  currency,
                })
              }
            >
              Download PDF
            </Button>
          </>
        }
      >
        {completedInvoice?.invoice && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[#16A34A] text-sm font-medium">
              <CheckCircle2 className="h-5 w-5" />
              <span>Payment recorded and inventory updated atomically.</span>
            </div>

            <div className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-xs space-y-1">
              <div className="flex justify-between font-semibold text-sm text-[#0F172A]">
                <span>{completedInvoice.invoice.store_snapshot?.name}</span>
                <span>{completedInvoice.invoice.invoice_number}</span>
              </div>
              <p className="text-[#64748B]">
                Customer: {completedInvoice.invoice.customer_snapshot?.full_name || 'Walk-in Customer'}
              </p>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-1.5 text-left">Item</th>
                  <th className="py-1.5 text-right">Qty</th>
                  <th className="py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {completedInvoice.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2">{it.product_name}</td>
                    <td className="py-2 text-right">{it.quantity}</td>
                    <td className="py-2 text-right font-medium">{formatCurrency(it.line_total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="pt-2 border-t border-[#E2E8F0] flex justify-between text-sm font-bold text-[#0F172A]">
              <span>Grand Total</span>
              <span>{formatCurrency(completedInvoice.invoice.grand_total, currency)}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
