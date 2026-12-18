import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, Printer, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Modal,
  statusTone,
  Textarea,
  useToast,
} from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { exportToCsv } from '../../utils/exportCsv';
import { exportInvoicePdf } from '../../utils/exportPdf';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function SalesPage() {
  const { organization, currentStore, currency, hasPermission } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [statusFilter, setStatusFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [selectedSale, setSelectedSale] = useState(null);
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundRestock, setRefundRestock] = useState(true);

  const { data: sales = [], isLoading, error, refetch } = useQuery({
    queryKey: ['sales', organization?.id, currentStore?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      let q = supabase
        .from('sales')
        .select('*, customer:customers(full_name, phone), items:sale_items(*), invoice:invoices(*)')
        .eq('organization_id', organization.id)
        .order('created_at', { ascending: false });
      if (currentStore?.id) q = q.eq('store_id', currentStore.id);
      const { data, error: err } = await q;
      if (err) throw err;
      return data || [];
    },
  });

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (methodFilter !== 'all' && s.payment_method !== methodFilter) return false;
      return true;
    });
  }, [sales, statusFilter, methodFilter]);

  const refundMutation = useMutation({
    mutationFn: async () => {
      if (!refundReason.trim()) throw new Error('Please provide a refund/cancellation reason');
      const { error: err } = await supabase.rpc('process_sale_refund', {
        p_org_id: organization.id,
        p_sale_id: refundTarget.id,
        p_reason: refundReason.trim(),
        p_restock: refundRestock,
      });
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['pos-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-data'] });
      toast.success('Refund/cancellation processed', 'Stock and audit logs have been updated.');
      setRefundTarget(null);
      setRefundReason('');
    },
    onError: (err) => toast.error('Refund failed', err.message),
  });

  if (error) return <ErrorState title="Unable to load sales" message={error.message} onRetry={refetch} />;

  const columns = [
    {
      key: 'invoice_number',
      label: 'Invoice #',
      sortable: true,
      render: (row) => <span className="font-semibold text-[#0F172A]">{row.invoice_number}</span>,
    },
    {
      key: 'created_at',
      label: 'Date',
      sortable: true,
      render: (row) => <span className="text-xs text-[#64748B]">{formatDateTime(row.created_at)}</span>,
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (row) => row.customer?.full_name || 'Walk-in Customer',
    },
    {
      key: 'payment_method',
      label: 'Method',
    },
    {
      key: 'grand_total',
      label: 'Grand Total',
      sortable: true,
      align: 'right',
      render: (row) => <span className="font-semibold">{formatCurrency(row.grand_total, currency)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <Badge tone={statusTone(row.status)}>{row.status}</Badge>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSelectedSale(row)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
            title="Inspect Invoice"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const inv = Array.isArray(row.invoice) ? row.invoice[0] : row.invoice;
              if (inv) exportInvoicePdf({ invoice: inv, items: row.items || [], currency });
            }}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            title="Download PDF"
          >
            <Download className="h-4 w-4" />
          </button>
          {hasPermission('cancel_sales') && !['cancelled', 'refunded'].includes(row.status) && (
            <button
              type="button"
              onClick={() => setRefundTarget(row)}
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
              title="Return / Refund"
            >
              <RotateCcw className="h-4 w-4" />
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
          <h1 className="text-xl font-bold text-[#0F172A]">Sales & Invoices</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Complete immutable record of customer bills, payments, and returns
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={Download}
          onClick={() =>
            exportToCsv('shopai-sales.csv', filteredSales, [
              { label: 'Invoice #', key: 'invoice_number' },
              { label: 'Date', key: 'created_at' },
              { label: 'Customer', accessor: (r) => r.customer?.full_name || 'Walk-in' },
              { label: 'Payment Method', key: 'payment_method' },
              { label: 'Subtotal', key: 'subtotal' },
              { label: 'Tax', key: 'tax_amount' },
              { label: 'Grand Total', key: 'grand_total' },
              { label: 'Status', key: 'status' },
            ])
          }
        >
          Export CSV
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={filteredSales}
        loading={isLoading}
        searchPlaceholder="Search invoice number..."
        searchKeys={['invoice_number', 'payment_method', 'customer.full_name']}
        emptyTitle="No sales recorded yet"
        emptyDescription="Complete a checkout in POS Billing to see invoices here."
        toolbarExtra={
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="unpaid">Unpaid</option>
              <option value="refunded">Refunded</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs"
            >
              <option value="all">All Payment Methods</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>
          </div>
        }
      />

      {/* Sale Detail Modal */}
      <Modal
        open={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
        title={`Invoice ${selectedSale?.invoice_number || ''}`}
        size="md"
        footer={
          <>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
              Print
            </Button>
            <Button
              icon={Download}
              onClick={() => {
                const inv = Array.isArray(selectedSale.invoice)
                  ? selectedSale.invoice[0]
                  : selectedSale.invoice;
                if (inv) exportInvoicePdf({ invoice: inv, items: selectedSale.items || [], currency });
              }}
            >
              Download PDF
            </Button>
          </>
        }
      >
        {selectedSale && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
              <div>
                <span className="text-[#64748B]">Customer:</span>{' '}
                <span className="font-medium text-[#0F172A]">
                  {selectedSale.customer?.full_name || 'Walk-in Customer'}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">Payment:</span>{' '}
                <span className="font-medium text-[#0F172A]">{selectedSale.payment_method}</span>
              </div>
              <div>
                <span className="text-[#64748B]">Date:</span>{' '}
                <span className="font-medium text-[#0F172A]">{formatDateTime(selectedSale.created_at)}</span>
              </div>
              <div>
                <span className="text-[#64748B]">Status:</span>{' '}
                <Badge tone={statusTone(selectedSale.status)}>{selectedSale.status}</Badge>
              </div>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2 text-left">Item</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Unit Price</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(selectedSale.items || []).map((it) => (
                  <tr key={it.id}>
                    <td className="py-2">{it.product_name}</td>
                    <td className="py-2 text-right">{it.quantity}</td>
                    <td className="py-2 text-right">{formatCurrency(it.unit_price, currency)}</td>
                    <td className="py-2 text-right font-medium">{formatCurrency(it.line_total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="pt-2 border-t border-[#E2E8F0] space-y-1 text-xs text-right">
              <p className="text-[#64748B]">Subtotal: {formatCurrency(selectedSale.subtotal, currency)}</p>
              <p className="text-[#64748B]">Discount: -{formatCurrency(selectedSale.discount_amount, currency)}</p>
              <p className="text-[#64748B]">Tax: {formatCurrency(selectedSale.tax_amount, currency)}</p>
              <p className="text-sm font-bold text-[#0F172A]">
                Grand Total: {formatCurrency(selectedSale.grand_total, currency)}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={`Refund / Cancel ${refundTarget?.invoice_number || ''}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={refundMutation.isPending} onClick={() => refundMutation.mutate()}>
              Confirm Refund
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Textarea
            label="Reason for Refund / Cancellation"
            required
            placeholder="Damaged item returned by customer..."
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-[#0F172A] cursor-pointer">
            <input
              type="checkbox"
              checked={refundRestock}
              onChange={(e) => setRefundRestock(e.target.checked)}
              className="rounded border-[#CBD5E1]"
            />
            Restock returned items back into store inventory ledger
          </label>
        </div>
      </Modal>
    </div>
  );
}
