import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Archive, Building2, Edit3, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  ErrorState,
  Input,
  Modal,
  useToast,
} from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { storeSchema } from '../../schemas/entitySchemas';
import { formatCurrency } from '../../utils/formatters';

export default function StoresPage() {
  const { organization, currency, subscription, refreshBusiness } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const { data: storesData = [], isLoading, error, refetch } = useQuery({
    queryKey: ['all-stores-perf', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const [storesRes, salesRes] = await Promise.all([
        supabase.from('stores').select('*').eq('organization_id', organization.id).order('created_at'),
        supabase
          .from('sales')
          .select('store_id, grand_total, status')
          .eq('organization_id', organization.id)
          .neq('status', 'cancelled')
          .neq('status', 'refunded'),
      ]);
      if (storesRes.error) throw storesRes.error;
      const salesByStore = {};
      (salesRes.data || []).forEach((s) => {
        if (!salesByStore[s.store_id]) salesByStore[s.store_id] = { revenue: 0, orders: 0 };
        salesByStore[s.store_id].revenue += Number(s.grand_total || 0);
        salesByStore[s.store_id].orders += 1;
      });
      return (storesRes.data || []).map((st) => ({
        ...st,
        total_revenue: salesByStore[st.id]?.revenue || 0,
        orders_count: salesByStore[st.id]?.orders || 0,
      }));
    },
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(storeSchema),
  });

  const openCreate = () => {
    const maxStores = subscription?.plan?.max_stores ?? 1;
    const activeCount = storesData.filter((s) => s.is_active).length;
    if (activeCount >= maxStores) {
      toast.warning('Store limit reached', `Your ${subscription?.plan?.name || 'current'} plan allows up to ${maxStores} active store(s).`);
      return;
    }
    setEditing(null);
    reset({
      name: '',
      code: `ST-${(storesData.length + 1).toString().padStart(2, '0')}`,
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      country: 'India',
      gstin: '',
      invoice_prefix: 'INV',
    });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    reset({
      name: row.name,
      code: row.code,
      phone: row.phone || '',
      email: row.email || '',
      address: row.address || '',
      city: row.city || '',
      state: row.state || '',
      country: row.country || 'India',
      gstin: row.gstin || '',
      invoice_prefix: row.invoice_prefix || 'INV',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      const payload = { ...values, organization_id: organization.id };
      if (editing) {
        const { error: err } = await supabase.from('stores').update(payload).eq('id', editing.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('stores').insert(payload);
        if (err) throw err;
      }
    },
    onSuccess: async () => {
      await refreshBusiness();
      queryClient.invalidateQueries({ queryKey: ['all-stores-perf'] });
      toast.success(editing ? 'Store updated' : 'Store created');
      setModalOpen(false);
    },
    onError: (err) => toast.error('Store error', err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: async (row) => {
      if (row.is_default) throw new Error('Cannot archive the primary default store');
      const { error: err } = await supabase
        .from('stores')
        .update({ is_active: !row.is_active })
        .eq('id', row.id);
      if (err) throw err;
    },
    onSuccess: async () => {
      await refreshBusiness();
      queryClient.invalidateQueries({ queryKey: ['all-stores-perf'] });
      toast.success('Store status updated');
    },
    onError: (err) => toast.error('Action blocked', err.message),
  });

  const chartData = useMemo(
    () => storesData.map((s) => ({ name: s.name, revenue: Number(s.total_revenue.toFixed(2)) })),
    [storesData]
  );

  if (error) return <ErrorState title="Unable to load stores" message={error.message} onRetry={refetch} />;

  const columns = [
    {
      key: 'name',
      label: 'Store Name',
      render: (r) => (
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-[#2563EB]" />
          <div>
            <p className="font-medium text-[#0F172A]">
              {r.name} {r.is_default && <Badge tone="brand" className="ml-1">Default</Badge>}
            </p>
            <p className="text-xs text-[#64748B]">Code: {r.code} • Prefix: {r.invoice_prefix}</p>
          </div>
        </div>
      ),
    },
    { key: 'city', label: 'Location', render: (r) => [r.city, r.state].filter(Boolean).join(', ') || '—' },
    { key: 'orders_count', label: 'Orders', align: 'right' },
    {
      key: 'total_revenue',
      label: 'Revenue',
      align: 'right',
      render: (r) => <span className="font-semibold">{formatCurrency(r.total_revenue, currency)}</span>,
    },
    {
      key: 'is_active',
      label: 'Status',
      render: (r) => <Badge tone={r.is_active ? 'success' : 'neutral'}>{r.is_active ? 'Active' : 'Archived'}</Badge>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          {!r.is_default && (
            <button
              type="button"
              onClick={() => toggleMutation.mutate(r)}
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
            >
              <Archive className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Stores & Multi-Branch Control</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Compare branch revenue and manage store-specific billing prefixes
          </p>
        </div>
        <Button size="sm" icon={Plus} onClick={openCreate}>
          Add Store
        </Button>
      </div>

      {chartData.length > 0 && (
        <Card>
          <CardHeader title="Store Performance Comparison" subtitle="Cumulative sales revenue across branches" />
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                <Bar dataKey="revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <DataTable
        columns={columns}
        data={storesData}
        loading={isLoading}
        searchPlaceholder="Search stores..."
        searchKeys={['name', 'code', 'city']}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Store' : 'Add New Store'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="store-form" loading={isSubmitting || saveMutation.isPending}>
              Save Store
            </Button>
          </>
        }
      >
        <form id="store-form" onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Store Name" required error={errors.name?.message} {...register('name')} />
            <Input label="Store Code" required error={errors.code?.message} {...register('code')} />
            <Input label="Invoice Prefix" required error={errors.invoice_prefix?.message} {...register('invoice_prefix')} />
            <Input label="Phone" {...register('phone')} />
            <Input label="Email" type="email" {...register('email')} />
            <Input label="GSTIN (Optional)" {...register('gstin')} />
            <Input label="City" {...register('city')} />
            <Input label="State" {...register('state')} />
          </div>
          <Input label="Address" {...register('address')} />
        </form>
      </Modal>
    </div>
  );
}
