import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Edit3, FileText, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  ErrorState,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { expenseSchema } from '../../schemas/entitySchemas';
import { uploadFileToBucket } from '../../services/storageService';
import { formatCurrency, formatDate } from '../../utils/formatters';

const EXPENSE_CATEGORIES = [
  'Rent',
  'Salary',
  'Electricity',
  'Internet',
  'Transportation',
  'Maintenance',
  'Marketing',
  'Other',
];

export default function ExpensesPage() {
  const { user } = useAuth();
  const { organization, currentStore, currency } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [receiptFile, setReceiptFile] = useState(null);
  const [catFilter, setCatFilter] = useState('all');

  const { data: expenses = [], isLoading, error, refetch } = useQuery({
    queryKey: ['expenses', organization?.id, currentStore?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      let q = supabase
        .from('expenses')
        .select('*')
        .eq('organization_id', organization.id)
        .order('expense_date', { ascending: false });
      if (currentStore?.id) q = q.eq('store_id', currentStore.id);
      const { data, error: err } = await q;
      if (err) throw err;
      return data || [];
    },
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(expenseSchema),
  });

  const openCreate = () => {
    setEditing(null);
    setReceiptFile(null);
    reset({
      category: 'Rent',
      title: '',
      amount: '',
      expense_date: new Date().toISOString().slice(0, 10),
      payment_method: 'Bank Transfer',
      reference_number: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setReceiptFile(null);
    reset({
      category: row.category,
      title: row.title,
      amount: row.amount,
      expense_date: row.expense_date,
      payment_method: row.payment_method,
      reference_number: row.reference_number || '',
      notes: row.notes || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      let receiptUrl = editing?.receipt_url || null;
      if (receiptFile) {
        receiptUrl = await uploadFileToBucket({
          bucket: 'expense-receipts',
          folder: organization.id,
          file: receiptFile,
        });
      }

      const payload = {
        ...values,
        organization_id: organization.id,
        store_id: currentStore.id,
        receipt_url: receiptUrl,
        created_by: user.id,
      };

      if (editing) {
        const { error: err } = await supabase.from('expenses').update(payload).eq('id', editing.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('expenses').insert(payload);
        if (err) throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      toast.success(editing ? 'Expense updated' : 'Expense recorded');
      setModalOpen(false);
    },
    onError: (err) => toast.error('Expense save failed', err.message),
  });

  const summary = useMemo(() => {
    const thisMonthPrefix = new Date().toISOString().slice(0, 7);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const monthlyExpenses = expenses
      .filter((e) => e.expense_date?.startsWith(thisMonthPrefix))
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    const byCat = {};
    expenses.forEach((e) => {
      byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount || 0);
    });
    const chartData = Object.entries(byCat).map(([category, amount]) => ({ category, amount }));
    return { totalExpenses, monthlyExpenses, chartData };
  }, [expenses]);

  const filtered = useMemo(
    () => (catFilter === 'all' ? expenses : expenses.filter((e) => e.category === catFilter)),
    [expenses, catFilter]
  );

  if (error) return <ErrorState title="Unable to load expenses" message={error.message} onRetry={refetch} />;

  const columns = [
    { key: 'expense_date', label: 'Date', sortable: true, render: (r) => formatDate(r.expense_date) },
    { key: 'title', label: 'Title', sortable: true, render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'category', label: 'Category', render: (r) => <Badge tone="neutral">{r.category}</Badge> },
    { key: 'payment_method', label: 'Method' },
    {
      key: 'amount',
      label: 'Amount',
      sortable: true,
      align: 'right',
      render: (r) => <span className="font-semibold">{formatCurrency(r.amount, currency)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          {r.receipt_url && (
            <a
              href={r.receipt_url}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-lg text-[#2563EB] hover:bg-[#EFF6FF]"
              title="View Receipt"
            >
              <FileText className="h-4 w-4" />
            </a>
          )}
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
          <h1 className="text-xl font-bold text-[#0F172A]">Expenses</h1>
          <p className="text-xs text-[#64748B] mt-0.5">Track operating costs, upload receipts, and monitor category spend</p>
        </div>
        <Button size="sm" icon={Plus} onClick={openCreate}>
          Add Expense
        </Button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <p className="text-xs text-[#64748B]">Total Recorded Expenses</p>
          <p className="text-2xl font-bold text-[#0F172A] mt-1">
            {formatCurrency(summary.totalExpenses, currency)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-[#64748B]">This Month Expenses</p>
          <p className="text-2xl font-bold text-[#2563EB] mt-1">
            {formatCurrency(summary.monthlyExpenses, currency)}
          </p>
        </Card>
        <Card className="sm:col-span-2 lg:col-span-1">
          <CardHeader title="Category Breakdown" className="mb-2" />
          <div className="h-32">
            {summary.chartData.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                  <YAxis hide />
                  <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                  <Bar dataKey="amount" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-xs text-[#64748B] pt-8 text-center">No expense data yet</p>
            )}
          </div>
        </Card>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        loading={isLoading}
        searchPlaceholder="Search expenses..."
        searchKeys={['title', 'category', 'reference_number']}
        emptyTitle="No expenses recorded"
        toolbarExtra={
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Expense' : 'Record Expense'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="expense-form" loading={isSubmitting || saveMutation.isPending}>
              Save Expense
            </Button>
          </>
        }
      >
        <form id="expense-form" onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Title" required error={errors.title?.message} {...register('title')} />
            <Select label="Category" options={EXPENSE_CATEGORIES} {...register('category')} />
            <Input label="Amount" type="number" step="0.01" required error={errors.amount?.message} {...register('amount')} />
            <Input label="Date" type="date" required error={errors.expense_date?.message} {...register('expense_date')} />
            <Select
              label="Payment Method"
              options={['Cash', 'UPI', 'Card', 'Bank Transfer', 'Other']}
              {...register('payment_method')}
            />
            <Input label="Reference #" {...register('reference_number')} />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#0F172A] mb-1">Upload Receipt (Optional)</label>
            <input
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-[#64748B]"
            />
          </div>
          <Textarea label="Notes" rows={2} {...register('notes')} />
        </form>
      </Modal>
    </div>
  );
}
