import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Edit3, Eye, Plus } from 'lucide-react';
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
import { customerSchema } from '../../schemas/entitySchemas';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function CustomersPage() {
  const { organization, currency } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const { data: customers = [], isLoading, error, refetch } = useQuery({
    queryKey: ['customers', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('customers')
        .select('*, sales:sales(id, invoice_number, grand_total, status, created_at)')
        .eq('organization_id', organization.id)
        .order('full_name');
      if (err) throw err;
      return data || [];
    },
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(customerSchema),
  });

  const openCreate = () => {
    setEditing(null);
    reset({ full_name: '', phone: '', email: '', address: '', gstin: '', notes: '' });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    reset({
      full_name: row.full_name,
      phone: row.phone || '',
      email: row.email || '',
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
        const { error: err } = await supabase.from('customers').update(payload).eq('id', editing.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('customers').insert(payload);
        if (err) throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      toast.success(editing ? 'Customer updated' : 'Customer added');
      setModalOpen(false);
    },
    onError: (err) => toast.error('Failed to save customer', err.message),
  });

  if (error) return <ErrorState title="Unable to load customers" message={error.message} onRetry={refetch} />;

  const columns = [
    {
      key: 'full_name',
      label: 'Customer',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F172A]">{r.full_name}</p>
          {r.email && <p className="text-xs text-[#64748B]">{r.email}</p>}
        </div>
      ),
    },
    { key: 'phone', label: 'Phone' },
    { key: 'orders_count', label: 'Orders', sortable: true, align: 'right' },
    {
      key: 'total_spent',
      label: 'Total Spending',
      sortable: true,
      align: 'right',
      render: (r) => <span className="font-medium">{formatCurrency(r.total_spent, currency)}</span>,
    },
    {
      key: 'outstanding_balance',
      label: 'Credit Due',
      sortable: true,
      align: 'right',
      render: (r) => (
        <span className={Number(r.outstanding_balance) > 0 ? 'font-semibold text-[#DC2626]' : 'text-[#64748B]'}>
          {formatCurrency(r.outstanding_balance, currency)}
        </span>
      ),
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
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Customers</h1>
          <p className="text-xs text-[#64748B] mt-0.5">Track buyer profiles, purchase history, and credit balances</p>
        </div>
        <Button size="sm" icon={Plus} onClick={openCreate}>
          Add Customer
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={customers}
        loading={isLoading}
        searchPlaceholder="Search customers by name or phone..."
        searchKeys={['full_name', 'phone', 'email']}
        emptyTitle="No customers added yet"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="customer-form" loading={isSubmitting || saveMutation.isPending}>
              Save Customer
            </Button>
          </>
        }
      >
        <form id="customer-form" onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Full Name" required error={errors.full_name?.message} {...register('full_name')} />
            <Input label="Phone" required error={errors.phone?.message} {...register('phone')} />
            <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
            <Input label="GSTIN (Optional)" {...register('gstin')} />
          </div>
          <Input label="Address" {...register('address')} />
          <Textarea label="Notes" rows={2} {...register('notes')} />
        </form>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.full_name || 'Customer Profile'}
        size="md"
      >
        {viewing && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <div><span className="text-[#64748B]">Phone:</span> {viewing.phone}</div>
              <div><span className="text-[#64748B]">Orders:</span> {viewing.orders_count}</div>
              <div><span className="text-[#64748B]">Total Spent:</span> {formatCurrency(viewing.total_spent, currency)}</div>
              <div><span className="text-[#64748B]">Outstanding Due:</span> {formatCurrency(viewing.outstanding_balance, currency)}</div>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A] mb-2">Purchase History</h3>
              {!viewing.sales?.length ? (
                <p className="text-xs text-[#64748B]">No invoices recorded for this customer yet.</p>
              ) : (
                <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-[10px]">
                  {viewing.sales.map((s) => (
                    <div key={s.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-medium text-[#0F172A]">{s.invoice_number}</span>
                        <span className="text-[#64748B] ml-2">{formatDateTime(s.created_at)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                        <span className="font-semibold">{formatCurrency(s.grand_total, currency)}</span>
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
