import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Download, SlidersHorizontal } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Input,
  Modal,
  Select,
  Tabs,
  Textarea,
  useToast,
} from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { exportToCsv } from '../../utils/exportCsv';
import { formatDateTime } from '../../utils/formatters';

export default function InventoryPage() {
  const { organization, stores, currentStore } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState('stock');
  const [stockFilter, setStockFilter] = useState('all');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const [adjustForm, setAdjustForm] = useState({
    product_id: '',
    movement_type: 'adjustment',
    direction: 'in',
    quantity: '',
    notes: '',
  });

  const [transferForm, setTransferForm] = useState({
    from_store_id: currentStore?.id || '',
    to_store_id: '',
    product_id: '',
    quantity: '',
    notes: '',
  });

  const { data: products = [] } = useQuery({
    queryKey: ['inv-products', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('products')
        .select('id, name, sku, min_stock, unit')
        .eq('organization_id', organization.id)
        .eq('is_active', true)
        .order('name');
      return data || [];
    },
  });

  const { data: inventoryRows = [], isLoading: invLoading, error: invError, refetch: refetchInv } = useQuery({
    queryKey: ['inventory-list', organization?.id, currentStore?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      let q = supabase
        .from('inventory')
        .select('*, product:products(id, name, sku, unit, min_stock, selling_price), store:stores(name, code)')
        .eq('organization_id', organization.id);
      if (currentStore?.id) q = q.eq('store_id', currentStore.id);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });

  const { data: movements = [], isLoading: movLoading } = useQuery({
    queryKey: ['inventory-movements', organization?.id, currentStore?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      let q = supabase
        .from('inventory_movements')
        .select('*, product:products(name, sku, unit), store:stores(name), actor:profiles(full_name)')
        .eq('organization_id', organization.id)
        .order('created_at', { ascending: false })
        .limit(200);
      if (currentStore?.id) q = q.eq('store_id', currentStore.id);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });

  const filteredInventory = useMemo(() => {
    return inventoryRows.filter((row) => {
      const qty = Number(row.quantity || 0);
      const min = Number(row.product?.min_stock || 0);
      if (stockFilter === 'low') return qty > 0 && qty <= min;
      if (stockFilter === 'out') return qty <= 0;
      if (stockFilter === 'in') return qty > min;
      return true;
    });
  }, [inventoryRows, stockFilter]);

  const adjustMutation = useMutation({
    mutationFn: async () => {
      const qty = Number(adjustForm.quantity);
      if (!adjustForm.product_id || qty <= 0) throw new Error('Select a product and enter quantity > 0');
      const signedQty = adjustForm.direction === 'out' ? -qty : qty;
      const { error } = await supabase.rpc('adjust_inventory', {
        p_org_id: organization.id,
        p_store_id: currentStore.id,
        p_product_id: adjustForm.product_id,
        p_quantity_change: signedQty,
        p_movement_type: adjustForm.movement_type,
        p_notes: adjustForm.notes || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory-list'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success('Inventory updated', 'Immutable stock movement recorded.');
      setAdjustOpen(false);
      setAdjustForm({ product_id: '', movement_type: 'adjustment', direction: 'in', quantity: '', notes: '' });
    },
    onError: (err) => toast.error('Adjustment failed', err.message),
  });

  const transferMutation = useMutation({
    mutationFn: async () => {
      const qty = Number(transferForm.quantity);
      if (!transferForm.product_id || !transferForm.from_store_id || !transferForm.to_store_id || qty <= 0) {
        throw new Error('Fill all transfer fields');
      }
      const { error } = await supabase.rpc('transfer_inventory', {
        p_org_id: organization.id,
        p_from_store_id: transferForm.from_store_id,
        p_to_store_id: transferForm.to_store_id,
        p_product_id: transferForm.product_id,
        p_quantity: qty,
        p_notes: transferForm.notes || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory-list'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      toast.success('Stock transferred', 'Both store ledgers updated.');
      setTransferOpen(false);
    },
    onError: (err) => toast.error('Transfer failed', err.message),
  });

  if (invError) return <ErrorState title="Unable to load inventory" message={invError.message} onRetry={refetchInv} />;

  const stockColumns = [
    {
      key: 'product',
      label: 'Product',
      sortable: true,
      sortValue: (r) => r.product?.name,
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F172A]">{r.product?.name}</p>
          <p className="text-xs text-[#64748B]">SKU: {r.product?.sku}</p>
        </div>
      ),
    },
    {
      key: 'store',
      label: 'Store',
      render: (r) => `${r.store?.name || ''} (${r.store?.code || ''})`,
    },
    {
      key: 'min_stock',
      label: 'Min Threshold',
      align: 'right',
      render: (r) => `${r.product?.min_stock ?? 0} ${r.product?.unit || ''}`,
    },
    {
      key: 'quantity',
      label: 'Available Stock',
      sortable: true,
      align: 'right',
      render: (r) => {
        const qty = Number(r.quantity || 0);
        const min = Number(r.product?.min_stock || 0);
        return (
          <Badge tone={qty <= 0 ? 'danger' : qty <= min ? 'warning' : 'success'}>
            {qty} {r.product?.unit || ''}
          </Badge>
        );
      },
    },
  ];

  const movementColumns = [
    {
      key: 'created_at',
      label: 'Timestamp',
      sortable: true,
      render: (r) => <span className="text-xs text-[#64748B]">{formatDateTime(r.created_at)}</span>,
    },
    {
      key: 'product',
      label: 'Product',
      render: (r) => (
        <div>
          <p className="font-medium">{r.product?.name}</p>
          <p className="text-xs text-[#64748B]">{r.product?.sku}</p>
        </div>
      ),
    },
    {
      key: 'movement_type',
      label: 'Type',
      render: (r) => <Badge tone="brand">{r.movement_type}</Badge>,
    },
    {
      key: 'quantity_change',
      label: 'Change',
      align: 'right',
      render: (r) => (
        <span className={`font-semibold ${Number(r.quantity_change) >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
          {Number(r.quantity_change) >= 0 ? `+${r.quantity_change}` : r.quantity_change}
        </span>
      ),
    },
    {
      key: 'previous_quantity',
      label: 'Prev → New',
      align: 'right',
      render: (r) => `${r.previous_quantity} → ${r.new_quantity}`,
    },
    {
      key: 'actor',
      label: 'Performed By',
      render: (r) => r.actor?.full_name || 'System',
    },
    {
      key: 'notes',
      label: 'Notes',
      render: (r) => <span className="text-xs text-[#64748B]">{r.notes || '—'}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Inventory & Stock Ledger</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Every stock update creates an immutable movement record
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={Download}
            onClick={() =>
              exportToCsv(
                activeTab === 'stock' ? 'inventory-stock.csv' : 'inventory-movements.csv',
                activeTab === 'stock' ? filteredInventory : movements
              )
            }
          >
            Export CSV
          </Button>
          {stores.length > 1 && (
            <Button
              variant="secondary"
              size="sm"
              icon={ArrowLeftRight}
              onClick={() => {
                setTransferForm({
                  from_store_id: currentStore?.id || stores[0]?.id || '',
                  to_store_id: stores.find((s) => s.id !== currentStore?.id)?.id || '',
                  product_id: '',
                  quantity: '',
                  notes: '',
                });
                setTransferOpen(true);
              }}
            >
              Transfer Stock
            </Button>
          )}
          <Button size="sm" icon={SlidersHorizontal} onClick={() => setAdjustOpen(true)}>
            Stock Adjustment
          </Button>
        </div>
      </div>

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'stock', label: 'Current Stock', count: filteredInventory.length },
          { id: 'ledger', label: 'Movement History Ledger', count: movements.length },
        ]}
      />

      {activeTab === 'stock' ? (
        <DataTable
          columns={stockColumns}
          data={filteredInventory}
          loading={invLoading}
          searchPlaceholder="Search inventory by product or SKU..."
          searchKeys={['product.name', 'product.sku']}
          emptyTitle="No inventory records yet"
          emptyDescription="Adjust stock or receive a purchase order to populate store stock."
          toolbarExtra={
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs"
            >
              <option value="all">All Stock Levels</option>
              <option value="in">Healthy Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock</option>
            </select>
          }
        />
      ) : (
        <DataTable
          columns={movementColumns}
          data={movements}
          loading={movLoading}
          searchPlaceholder="Search movements by product or notes..."
          searchKeys={['product.name', 'movement_type', 'notes']}
          emptyTitle="No stock movements recorded"
        />
      )}

      {/* Stock Adjustment Modal */}
      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Record Stock Adjustment"
        subtitle={`Store: ${currentStore?.name || ''}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjustOpen(false)}>
              Cancel
            </Button>
            <Button loading={adjustMutation.isPending} onClick={() => adjustMutation.mutate()}>
              Save Adjustment
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Product"
            required
            placeholder="Select product"
            value={adjustForm.product_id}
            onChange={(e) => setAdjustForm({ ...adjustForm, product_id: e.target.value })}
            options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.sku})` }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Movement Type"
              value={adjustForm.movement_type}
              onChange={(e) => setAdjustForm({ ...adjustForm, movement_type: e.target.value })}
              options={[
                { value: 'adjustment', label: 'Manual Adjustment' },
                { value: 'damage', label: 'Damage / Loss' },
                { value: 'return', label: 'Customer Return' },
                { value: 'purchase', label: 'Direct Stock In' },
              ]}
            />
            <Select
              label="Direction"
              value={adjustForm.direction}
              onChange={(e) => setAdjustForm({ ...adjustForm, direction: e.target.value })}
              options={[
                { value: 'in', label: 'Stock In (+)' },
                { value: 'out', label: 'Stock Out (-)' },
              ]}
            />
          </div>
          <Input
            label="Quantity"
            type="number"
            min="0.01"
            step="0.01"
            required
            value={adjustForm.quantity}
            onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
          />
          <Textarea
            label="Reason / Notes"
            value={adjustForm.notes}
            onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })}
            placeholder="Cycle count reconciliation..."
          />
        </div>
      </Modal>

      {/* Inter-Store Transfer Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Stock Between Stores"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button loading={transferMutation.isPending} onClick={() => transferMutation.mutate()}>
              Confirm Transfer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="From Store"
            required
            value={transferForm.from_store_id}
            onChange={(e) => setTransferForm({ ...transferForm, from_store_id: e.target.value })}
            options={stores.map((s) => ({ value: s.id, label: s.name }))}
          />
          <Select
            label="To Store"
            required
            value={transferForm.to_store_id}
            onChange={(e) => setTransferForm({ ...transferForm, to_store_id: e.target.value })}
            options={stores.map((s) => ({ value: s.id, label: s.name }))}
          />
          <Select
            label="Product"
            required
            placeholder="Select product"
            value={transferForm.product_id}
            onChange={(e) => setTransferForm({ ...transferForm, product_id: e.target.value })}
            options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.sku})` }))}
          />
          <Input
            label="Quantity"
            type="number"
            min="0.01"
            step="0.01"
            required
            value={transferForm.quantity}
            onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })}
          />
          <Textarea
            label="Transfer Notes"
            value={transferForm.notes}
            onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
          />
        </div>
      </Modal>
    </div>
  );
}
