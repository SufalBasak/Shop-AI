import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, Plus, Printer, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Input,
  Modal,
  Select,
  statusTone,
  Textarea,
  useToast,
} from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { formatCurrency, formatDate } from '../../utils/formatters';

export default function PurchasesPage() {
  const { user } = useAuth();
  const { organization, currentStore, currency } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [viewPO, setViewPO] = useState(null);
  const [poForm, setPoForm] = useState({
    supplier_id: '',
    expected_date: '',
    payment_status: 'unpaid',
    paid_amount: 0,
    notes: '',
  });
  const [poItems, setPoItems] = useState([{ product_id: '', quantity: 1, unit_cost: 0, tax_percentage: 0 }]);

  const { data: purchases = [], isLoading, error, refetch } = useQuery({
    queryKey: ['purchases', organization?.id, currentStore?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      let q = supabase
        .from('purchases')
        .select('*, supplier:suppliers(name, company_name), items:purchase_items(*, product:products(name, sku))')
        .eq('organization_id', organization.id)
        .order('created_at', { ascending: false });
      if (currentStore?.id) q = q.eq('store_id', currentStore.id);
      const { data, error: err } = await q;
      if (err) throw err;
      return data || [];
    },
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['po-suppliers', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('suppliers')
        .select('id, name, company_name')
        .eq('organization_id', organization.id)
        .eq('is_active', true)
        .order('name');
      return data || [];
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ['po-products', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('products')
        .select('id, name, sku, purchase_price, tax_percentage')
        .eq('organization_id', organization.id)
        .eq('is_active', true)
        .order('name');
      return data || [];
    },
  });

  const totals = useMemo(() => {
    let sub = 0;
    let tax = 0;
    poItems.forEach((it) => {
      const base = Number(it.quantity || 0) * Number(it.unit_cost || 0);
      const t = base * (Number(it.tax_percentage || 0) / 100);
      sub += base;
      tax += t;
    });
    return { subtotal: sub, tax, total: sub + tax };
  }, [poItems]);

  const createPoMutation = useMutation({
    mutationFn: async () => {
      if (!poForm.supplier_id) throw new Error('Select a supplier');
      const validItems = poItems.filter((i) => i.product_id && Number(i.quantity) > 0);
      if (validItems.length === 0) throw new Error('Add at least one product item');

      const poNumber = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(
        100 + Math.random() * 900
      )}`;

      const { data: po, error: poErr } = await supabase
        .from('purchases')
        .insert({
          organization_id: organization.id,
          store_id: currentStore.id,
          supplier_id: poForm.supplier_id,
          purchase_number: poNumber,
          status: 'ordered',
          payment_status: poForm.payment_status,
          subtotal: totals.subtotal,
          tax_amount: totals.tax,
          total_amount: totals.total,
          paid_amount: poForm.payment_status === 'paid' ? totals.total : Number(poForm.paid_amount || 0),
          expected_date: poForm.expected_date || null,
          notes: poForm.notes || null,
          created_by: user.id,
        })
        .select('*')
        .single();
      if (poErr) throw poErr;

      const itemsPayload = validItems.map((it) => {
        const base = Number(it.quantity) * Number(it.unit_cost);
        const t = base * (Number(it.tax_percentage || 0) / 100);
        return {
          organization_id: organization.id,
          purchase_id: po.id,
          product_id: it.product_id,
          quantity: Number(it.quantity),
          unit_cost: Number(it.unit_cost),
          tax_percentage: Number(it.tax_percentage || 0),
          tax_amount: Number(t.toFixed(2)),
          total_cost: Number((base + t).toFixed(2)),
        };
      });

      const { error: itemsErr } = await supabase.from('purchase_items').insert(itemsPayload);
      if (itemsErr) throw itemsErr;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      toast.success('Purchase Order created');
      setCreateOpen(false);
      setPoItems([{ product_id: '', quantity: 1, unit_cost: 0, tax_percentage: 0 }]);
    },
    onError: (err) => toast.error('Failed to create PO', err.message),
  });

  const receivePoMutation = useMutation({
    mutationFn: async (poId) => {
      const { error: err } = await supabase.rpc('receive_purchase', {
        p_org_id: organization.id,
        p_purchase_id: poId,
      });
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-list'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success('Purchase received', 'Inventory and stock ledger updated.');
    },
    onError: (err) => toast.error('Receive failed', err.message),
  });

  if (error) return <ErrorState title="Unable to load purchases" message={error.message} onRetry={refetch} />;

  const columns = [
    {
      key: 'purchase_number',
      label: 'PO #',
      sortable: true,
      render: (r) => <span className="font-semibold text-[#0F172A]">{r.purchase_number}</span>,
    },
    {
      key: 'supplier',
      label: 'Supplier',
      render: (r) => r.supplier?.company_name || r.supplier?.name || '—',
    },
    {
      key: 'created_at',
      label: 'Created',
      sortable: true,
      render: (r) => formatDate(r.created_at),
    },
    {
      key: 'total_amount',
      label: 'Total Cost',
      sortable: true,
      align: 'right',
      render: (r) => <span className="font-semibold">{formatCurrency(r.total_amount, currency)}</span>,
    },
    {
      key: 'payment_status',
      label: 'Payment',
      render: (r) => <Badge tone={statusTone(r.payment_status)}>{r.payment_status}</Badge>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewPO(r)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
            title="View PO Receipt"
          >
            <Eye className="h-4 w-4" />
          </button>
          {['draft', 'ordered', 'partially_received'].includes(r.status) && (
            <Button
              size="sm"
              variant="success"
              icon={CheckCircle2}
              loading={receivePoMutation.isPending}
              onClick={() => receivePoMutation.mutate(r.id)}
            >
              Receive
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Purchase Orders</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Create supplier orders and receive stock directly into your inventory ledger
          </p>
        </div>
        <Button size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
          Create Purchase Order
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={purchases}
        loading={isLoading}
        searchPlaceholder="Search PO number or supplier..."
        searchKeys={['purchase_number', 'supplier.name', 'supplier.company_name']}
        emptyTitle="No purchase orders yet"
        emptyDescription="Create a purchase order to restock inventory from your suppliers."
      />

      {/* Create PO Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Purchase Order"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button loading={createPoMutation.isPending} onClick={() => createPoMutation.mutate()}>
              Create Purchase Order
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <Select
              label="Supplier"
              required
              placeholder="Select supplier"
              value={poForm.supplier_id}
              onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })}
              options={suppliers.map((s) => ({
                value: s.id,
                label: s.company_name ? `${s.name} (${s.company_name})` : s.name,
              }))}
            />
            <Input
              label="Expected Delivery"
              type="date"
              value={poForm.expected_date}
              onChange={(e) => setPoForm({ ...poForm, expected_date: e.target.value })}
            />
            <Select
              label="Payment Status"
              value={poForm.payment_status}
              onChange={(e) => setPoForm({ ...poForm, payment_status: e.target.value })}
              options={[
                { value: 'unpaid', label: 'Unpaid (Credit)' },
                { value: 'partially_paid', label: 'Partially Paid' },
                { value: 'paid', label: 'Paid in Full' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A]">Order Items</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setPoItems([...poItems, { product_id: '', quantity: 1, unit_cost: 0, tax_percentage: 0 }])
                }
              >
                + Add Line
              </Button>
            </div>
            {poItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                <div className="col-span-5">
                  <Select
                    label={idx === 0 ? 'Product' : undefined}
                    placeholder="Select product"
                    value={it.product_id}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      const copy = [...poItems];
                      copy[idx].product_id = e.target.value;
                      if (prod) {
                        copy[idx].unit_cost = prod.purchase_price;
                        copy[idx].tax_percentage = prod.tax_percentage;
                      }
                      setPoItems(copy);
                    }}
                    options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.sku})` }))}
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    label={idx === 0 ? 'Qty' : undefined}
                    type="number"
                    min="1"
                    value={it.quantity}
                    onChange={(e) => {
                      const copy = [...poItems];
                      copy[idx].quantity = e.target.value;
                      setPoItems(copy);
                    }}
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    label={idx === 0 ? 'Unit Cost' : undefined}
                    type="number"
                    step="0.01"
                    value={it.unit_cost}
                    onChange={(e) => {
                      const copy = [...poItems];
                      copy[idx].unit_cost = e.target.value;
                      setPoItems(copy);
                    }}
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    label={idx === 0 ? 'Tax %' : undefined}
                    type="number"
                    step="0.1"
                    value={it.tax_percentage}
                    onChange={(e) => {
                      const copy = [...poItems];
                      copy[idx].tax_percentage = e.target.value;
                      setPoItems(copy);
                    }}
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setPoItems(poItems.filter((_, i) => i !== idx))}
                    className="p-2 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <Textarea
            label="Notes"
            rows={2}
            value={poForm.notes}
            onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })}
          />

          <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] text-right text-sm font-bold text-[#0F172A]">
            Total PO Cost: {formatCurrency(totals.total, currency)}
          </div>
        </div>
      </Modal>

      {/* View PO Receipt */}
      <Modal
        open={Boolean(viewPO)}
        onClose={() => setViewPO(null)}
        title={`Purchase Receipt — ${viewPO?.purchase_number || ''}`}
        size="md"
        footer={
          <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
            Print Receipt
          </Button>
        }
      >
        {viewPO && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <div>
                <span className="text-[#64748B]">Supplier:</span>{' '}
                <span className="font-medium text-[#0F172A]">{viewPO.supplier?.name}</span>
              </div>
              <div>
                <span className="text-[#64748B]">Status:</span>{' '}
                <Badge tone={statusTone(viewPO.status)}>{viewPO.status}</Badge>
              </div>
              <div>
                <span className="text-[#64748B]">Created:</span> {formatDate(viewPO.created_at)}
              </div>
              <div>
                <span className="text-[#64748B]">Total:</span>{' '}
                <span className="font-semibold">{formatCurrency(viewPO.total_amount, currency)}</span>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2 text-left">Product</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Unit Cost</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(viewPO.items || []).map((it) => (
                  <tr key={it.id}>
                    <td className="py-2">{it.product?.name}</td>
                    <td className="py-2 text-right">{it.quantity}</td>
                    <td className="py-2 text-right">{formatCurrency(it.unit_cost, currency)}</td>
                    <td className="py-2 text-right font-medium">{formatCurrency(it.total_cost, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
