import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, Edit3, Eye, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Input,
  Modal,
  statusTone,
  Textarea,
  useToast,
} from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { supplierSchema } from '../../schemas/entitySchemas';
import { formatCurrency, formatDate } from '../../utils/formatters';

export default function SuppliersPage() {
  const { organization, currency } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const { data: suppliers = [], isLoading, error, refetch } = useQuery({
    queryKey: ['suppliers', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('suppliers')
        .select('*, purchases:purchases(id, purchase_number, total_amount, status, created_at)')
        .eq('organization_id', organization.id)
        .order('name');
      if (err) throw err;
      return data || [];
    },
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(supplierSchema),
  });

  const openCreate = () => {
    setEditing(null);
    reset({ name: '', company_name: '', email: '', phone: '', address: '', gstin: '', notes: '' });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    reset({
      name: row.name,
      company_name: row.company_name || '',
      email: row.email || '',
      phone: row.phone || '',
      address: row.address || '',
      gstin: row.gstin || '',
      notes: row.notes || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      const payload = { ...values, organization_id: organization.id };
      if (editing) {
        const { error: err } = await supabase.from('suppliers').update(payload).eq('id', editing.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('suppliers').insert(payload);
        if (err) throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success(editing ? 'Supplier updated' : 'Supplier added');
      setModalOpen(false);
    },
    onError: (err) => toast.error('Failed to save supplier', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: async (row) => {
      const { error: err } = await supabase
        .from('suppliers')
        .update({ is_active: !row.is_active })
        .eq('id', row.id);
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast.success('Supplier status updated');
    },
  });

  if (error) return <ErrorState title="Unable to load suppliers" message={error.message} onRetry={refetch} />;

  const columns = [
    {
      key: 'name',
      label: 'Supplier',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F172A]">{r.name}</p>
          {r.company_name && <p className="text-xs text-[#64748B]">{r.company_name}</p>}
        </div>
      ),
    },
    { key: 'phone', label: 'Phone' },
    { key: 'gstin', label: 'GSTIN', render: (r) => r.gstin || '—' },
    {
      key: 'outstanding_balance',
      label: 'Payable Balance',
      sortable: true,
      align: 'right',
      render: (r) => (
        <span className={Number(r.outstanding_balance) > 0 ? 'font-semibold text-[#DC2626]' : ''}>
          {formatCurrency(r.outstanding_balance, currency)}
        </span>
      ),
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
            onClick={() => setViewing(r)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => archiveMutation.mutate(r)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <Archive className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Suppliers</h1>
          <p className="text-xs text-[#64748B] mt-0.5">Manage vendor contacts, GST details, and payables</p>
        </div>
        <Button size="sm" icon={Plus} onClick={openCreate}>
          Add Supplier
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={suppliers}
        loading={isLoading}
        searchPlaceholder="Search suppliers..."
        searchKeys={['name', 'company_name', 'phone', 'gstin']}
        emptyTitle="No suppliers added yet"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Supplier' : 'Add Supplier'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="supplier-form" loading={isSubmitting || saveMutation.isPending}>
              Save Supplier
            </Button>
          </>
        }
      >
        <form id="supplier-form" onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Contact Name" required error={errors.name?.message} {...register('name')} />
            <Input label="Company Name" {...register('company_name')} />
            <Input label="Phone" required error={errors.phone?.message} {...register('phone')} />
            <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
            <Input label="GSTIN" {...register('gstin')} />
            <Input label="Address" {...register('address')} />
          </div>
          <Textarea label="Notes" rows={2} {...register('notes')} />
        </form>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.company_name || viewing?.name || 'Supplier Details'}
        size="md"
      >
        {viewing && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <div><span className="text-[#64748B]">Contact:</span> {viewing.name}</div>
              <div><span className="text-[#64748B]">Phone:</span> {viewing.phone}</div>
              <div><span className="text-[#64748B]">Email:</span> {viewing.email || '—'}</div>
              <div><span className="text-[#64748B]">Payable:</span> {formatCurrency(viewing.outstanding_balance, currency)}</div>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A] mb-2">Purchase History</h3>
              {!viewing.purchases?.length ? (
                <p className="text-xs text-[#64748B]">No purchase orders recorded with this supplier.</p>
              ) : (
                <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-[10px]">
                  {viewing.purchases.map((po) => (
                    <div key={po.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-medium text-[#0F172A]">{po.purchase_number}</span>
                        <span className="text-[#64748B] ml-2">{formatDate(po.created_at)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={statusTone(po.status)}>{po.status}</Badge>
                        <span className="font-semibold">{formatCurrency(po.total_amount, currency)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
