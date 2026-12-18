import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileText } from 'lucide-react';
import { Button, Card, CardHeader, ErrorState, Skeleton, Tabs } from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { exportToCsv } from '../../utils/exportCsv';
import { exportTableToPdf } from '../../utils/exportPdf';
import { formatCurrency } from '../../utils/formatters';

const COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#64748B', '#1D4ED8', '#DC2626'];

export default function ReportsPage() {
  const { organization, stores, currency } = useBusiness();
  const [activeReport, setActiveReport] = useState('sales');
  const [storeFilter, setStoreFilter] = useState('all');
  const [granularity, setGranularity] = useState('daily');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['reports-data', organization?.id, storeFilter, startDate, endDate],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const orgId = organization.id;
      const startIso = `${startDate}T00:00:00.000Z`;
      const endIso = `${endDate}T23:59:59.999Z`;

      let salesQ = supabase
        .from('sales')
        .select('*, customer:customers(full_name)')
        .eq('organization_id', orgId)
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .neq('status', 'cancelled')
        .neq('status', 'refunded');
      if (storeFilter !== 'all') salesQ = salesQ.eq('store_id', storeFilter);

      let itemsQ = supabase
        .from('sale_items')
        .select('*, product:products(category:categories(name))')
        .eq('organization_id', orgId)
        .gte('created_at', startIso)
        .lte('created_at', endIso);

      let invQ = supabase
        .from('inventory')
        .select('quantity, store:stores(name), product:products(name, sku, purchase_price, selling_price)')
        .eq('organization_id', orgId);
      if (storeFilter !== 'all') invQ = invQ.eq('store_id', storeFilter);

      let purchQ = supabase
        .from('purchases')
        .select('*, supplier:suppliers(name, company_name)')
        .eq('organization_id', orgId)
        .gte('created_at', startIso)
        .lte('created_at', endIso);
      if (storeFilter !== 'all') purchQ = purchQ.eq('store_id', storeFilter);

      let expQ = supabase
        .from('expenses')
        .select('*')
        .eq('organization_id', orgId)
        .gte('expense_date', startDate)
        .lte('expense_date', endDate);
      if (storeFilter !== 'all') expQ = expQ.eq('store_id', storeFilter);

      const [salesRes, itemsRes, invRes, purchRes, expRes, suppRes, custRes] = await Promise.all([
        salesQ,
        itemsQ,
        invQ,
        purchQ,
        expQ,
        supabase.from('suppliers').select('*').eq('organization_id', orgId),
        supabase.from('customers').select('*').eq('organization_id', orgId),
      ]);

      if (salesRes.error) throw salesRes.error;
      return {
        sales: salesRes.data || [],
        saleItems: itemsRes.data || [],
        inventory: invRes.data || [],
        purchases: purchRes.data || [],
        expenses: expRes.data || [],
        suppliers: suppRes.data || [],
        customers: custRes.data || [],
      };
    },
  });

  const computed = useMemo(() => {
    if (!data) return null;
    const validSaleIds = new Set(data.sales.map((s) => s.id));
    const validItems = data.saleItems.filter((i) => validSaleIds.has(i.sale_id));

    // Gross revenue vs net revenue vs COGS vs gross profit vs operating expenses
    const grossRevenue = data.sales.reduce((s, x) => s + Number(x.grand_total || 0), 0);
    const totalTax = data.sales.reduce((s, x) => s + Number(x.tax_amount || 0), 0);
    const netRevenueExTax = grossRevenue - totalTax;

    let cogs = 0;
    let itemsWithMissingCost = 0;
    const productPerfMap = {};
    const categoryPerfMap = {};

    validItems.forEach((it) => {
      const qty = Number(it.quantity || 0);
      const unitCost = Number(it.cost_price || 0);
      if (unitCost === 0) itemsWithMissingCost += 1;
      cogs += unitCost * qty;

      if (!productPerfMap[it.product_id]) {
        productPerfMap[it.product_id] = { name: it.product_name, sku: it.sku, qty: 0, revenue: 0, cogs: 0 };
      }
      productPerfMap[it.product_id].qty += qty;
      productPerfMap[it.product_id].revenue += Number(it.line_total || 0);
      productPerfMap[it.product_id].cogs += unitCost * qty;

      const cat = it.product?.category?.name || 'Uncategorized';
      if (!categoryPerfMap[cat]) categoryPerfMap[cat] = { name: cat, revenue: 0, qty: 0 };
      categoryPerfMap[cat].revenue += Number(it.line_total || 0);
      categoryPerfMap[cat].qty += qty;
    });

    const totalExpenses = data.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const grossProfit = netRevenueExTax - cogs;
    const estimatedNetProfit = grossProfit - totalExpenses;

    // Group sales by daily / weekly / monthly / annual
    const seriesMap = {};
    data.sales.forEach((s) => {
      const d = new Date(s.created_at);
      let key = s.created_at.slice(0, 10);
      if (granularity === 'monthly') key = s.created_at.slice(0, 7);
      else if (granularity === 'annual') key = String(d.getFullYear());
      else if (granularity === 'weekly') {
        const weekStart = new Date(d);
        weekStart.setDate(d.getDate() - d.getDay());
        key = weekStart.toISOString().slice(0, 10);
      }
      if (!seriesMap[key]) seriesMap[key] = { period: key, revenue: 0, orders: 0 };
      seriesMap[key].revenue += Number(s.grand_total || 0);
      seriesMap[key].orders += 1;
    });
    const salesSeries = Object.values(seriesMap).sort((a, b) => a.period.localeCompare(b.period));

    const inventoryValuation = data.inventory.map((row) => ({
      product: row.product?.name || 'Unknown',
      sku: row.product?.sku || '',
      store: row.store?.name || '',
      quantity: Number(row.quantity || 0),
      costValue: Number(row.quantity || 0) * Number(row.product?.purchase_price || 0),
      retailValue: Number(row.quantity || 0) * Number(row.product?.selling_price || 0),
    }));

    const totalCostValuation = inventoryValuation.reduce((s, r) => s + r.costValue, 0);
    const totalRetailValuation = inventoryValuation.reduce((s, r) => s + r.retailValue, 0);

    return {
      grossRevenue,
      netRevenueExTax,
      totalTax,
      cogs,
      grossProfit,
      totalExpenses,
      estimatedNetProfit,
      itemsWithMissingCost,
      salesSeries,
      productPerf: Object.values(productPerfMap).sort((a, b) => b.revenue - a.revenue),
      categoryPerf: Object.values(categoryPerfMap).sort((a, b) => b.revenue - a.revenue),
      inventoryValuation,
      totalCostValuation,
      totalRetailValuation,
    };
  }, [data, granularity]);

  const handleExport = (type) => {
    if (!computed) return;
    let title = 'ShopAI Report';
    let columns = [];
    let rows = [];

    if (activeReport === 'sales') {
      title = 'Sales Report';
      columns = [
        { label: 'Period', key: 'period' },
        { label: 'Orders', key: 'orders' },
        { label: 'Revenue', accessor: (r) => r.revenue.toFixed(2) },
      ];
      rows = computed.salesSeries;
    } else if (activeReport === 'products') {
      title = 'Product & Category Performance';
      columns = [
        { label: 'Product', key: 'name' },
        { label: 'SKU', key: 'sku' },
        { label: 'Units Sold', key: 'qty' },
        { label: 'Revenue', accessor: (r) => r.revenue.toFixed(2) },
        { label: 'COGS', accessor: (r) => r.cogs.toFixed(2) },
      ];
      rows = computed.productPerf;
    } else if (activeReport === 'inventory') {
      title = 'Inventory Valuation';
      columns = [
        { label: 'Product', key: 'product' },
        { label: 'Store', key: 'store' },
        { label: 'Quantity', key: 'quantity' },
        { label: 'Cost Value', accessor: (r) => r.costValue.toFixed(2) },
        { label: 'Retail Value', accessor: (r) => r.retailValue.toFixed(2) },
      ];
      rows = computed.inventoryValuation;
    } else if (activeReport === 'purchases') {
      title = 'Purchase & Supplier Report';
      columns = [
        { label: 'PO #', key: 'purchase_number' },
        { label: 'Supplier', accessor: (r) => r.supplier?.name || '' },
        { label: 'Status', key: 'status' },
        { label: 'Total Cost', key: 'total_amount' },
      ];
      rows = data.purchases;
    } else if (activeReport === 'customers') {
      title = 'Customer Report';
      columns = [
        { label: 'Customer', key: 'full_name' },
        { label: 'Phone', key: 'phone' },
        { label: 'Orders', key: 'orders_count' },
        { label: 'Total Spent', key: 'total_spent' },
        { label: 'Outstanding', key: 'outstanding_balance' },
      ];
      rows = data.customers;
    } else {
      title = 'Profit & Expense Summary';
      columns = [
        { label: 'Title', key: 'title' },
        { label: 'Category', key: 'category' },
        { label: 'Date', key: 'expense_date' },
        { label: 'Amount', key: 'amount' },
      ];
      rows = data.expenses;
    }

    if (type === 'csv') exportToCsv(`shopai-${activeReport}.csv`, rows, columns);
    else exportTableToPdf({ title, subtitle: `${startDate} to ${endDate}`, columns, rows, filename: `shopai-${activeReport}.pdf` });
  };

  if (error) return <ErrorState title="Unable to load reports" message={error.message} onRetry={refetch} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Reports & Financial Analytics</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Accurate revenue, COGS gross profit, inventory valuation, and tax-ready exports
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs"
          >
            <option value="all">All Accessible Stores</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 px-2.5 rounded-[10px] border border-[#E2E8F0] bg-white text-xs"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-9 px-2.5 rounded-[10px] border border-[#E2E8F0] bg-white text-xs"
          />
          <Button variant="secondary" size="sm" icon={Download} onClick={() => handleExport('csv')}>
            CSV
          </Button>
          <Button variant="secondary" size="sm" icon={FileText} onClick={() => handleExport('pdf')}>
            PDF
          </Button>
        </div>
      </div>

      <Tabs
        activeTab={activeReport}
        onChange={setActiveReport}
        tabs={[
          { id: 'sales', label: 'Sales Reports' },
          { id: 'products', label: 'Product & Category' },
          { id: 'inventory', label: 'Inventory Valuation' },
          { id: 'purchases', label: 'Purchases & Suppliers' },
          { id: 'customers', label: 'Customers' },
          { id: 'profit', label: 'Profit & Expenses' },
        ]}
      />

      {isLoading || !computed ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          {activeReport === 'sales' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                {['daily', 'weekly', 'monthly', 'annual'].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGranularity(g)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium capitalize border cursor-pointer ${
                      granularity === g
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-[#64748B] border-[#E2E8F0]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <Card>
                <CardHeader title={`${granularity.toUpperCase()} Sales Revenue`} />
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={computed.salesSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                      <Line type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}

          {activeReport === 'products' && (
            <div className="grid lg:grid-cols-2 gap-5">
              <Card>
                <CardHeader title="Top Products by Revenue" />
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={computed.productPerf.slice(0, 8)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                      <Bar dataKey="revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card>
                <CardHeader title="Category Performance" />
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={computed.categoryPerf} dataKey="revenue" nameKey="name" outerRadius={90}>
                        {computed.categoryPerf.map((_, idx) => (
                          <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}

          {activeReport === 'inventory' && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <Card>
                  <p className="text-xs text-[#64748B]">Total Stock Valuation (At Cost)</p>
                  <p className="text-2xl font-bold text-[#0F172A] mt-1">
                    {formatCurrency(computed.totalCostValuation, currency)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[#64748B]">Potential Retail Valuation (At Selling Price)</p>
                  <p className="text-2xl font-bold text-[#16A34A] mt-1">
                    {formatCurrency(computed.totalRetailValuation, currency)}
                  </p>
                </Card>
              </div>
              <Card>
                <CardHeader title="Store Inventory Valuation Breakdown" />
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                        <th className="py-2">Product</th>
                        <th className="py-2">Store</th>
                        <th className="py-2 text-right">Qty</th>
                        <th className="py-2 text-right">Cost Value</th>
                        <th className="py-2 text-right">Retail Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {computed.inventoryValuation.map((r, idx) => (
                        <tr key={idx}>
                          <td className="py-2 font-medium">{r.product}</td>
                          <td className="py-2">{r.store}</td>
                          <td className="py-2 text-right">{r.quantity}</td>
                          <td className="py-2 text-right">{formatCurrency(r.costValue, currency)}</td>
                          <td className="py-2 text-right font-semibold">{formatCurrency(r.retailValue, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {activeReport === 'purchases' && (
            <Card>
              <CardHeader title="Supplier & Purchase Summary" />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                      <th className="py-2">Supplier</th>
                      <th className="py-2">Phone</th>
                      <th className="py-2 text-right">Payable Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {data.suppliers.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 font-medium">{s.company_name || s.name}</td>
                        <td className="py-2">{s.phone}</td>
                        <td className="py-2 text-right font-semibold">
                          {formatCurrency(s.outstanding_balance, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {activeReport === 'customers' && (
            <Card>
              <CardHeader title="Customer Spend & Credit Summary" />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                      <th className="py-2">Customer</th>
                      <th className="py-2">Phone</th>
                      <th className="py-2 text-right">Orders</th>
                      <th className="py-2 text-right">Total Spent</th>
                      <th className="py-2 text-right">Credit Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {data.customers.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2 font-medium">{c.full_name}</td>
                        <td className="py-2">{c.phone}</td>
                        <td className="py-2 text-right">{c.orders_count}</td>
                        <td className="py-2 text-right font-semibold">{formatCurrency(c.total_spent, currency)}</td>
                        <td className="py-2 text-right text-[#DC2626]">
                          {formatCurrency(c.outstanding_balance, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {activeReport === 'profit' && (
            <div className="space-y-4">
              {computed.itemsWithMissingCost > 0 && (
                <div className="p-3 rounded-[10px] bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                  Note: {computed.itemsWithMissingCost} sold line item(s) had a 0 purchase cost price, so profit below is shown as an <strong>Estimated Profit</strong>.
                </div>
              )}
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <Card>
                  <p className="text-xs text-[#64748B]">Gross Sales Revenue (Incl. Tax)</p>
                  <p className="text-lg font-bold text-[#0F172A] mt-1">
                    {formatCurrency(computed.grossRevenue, currency)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[#64748B]">Net Revenue (Excl. Tax)</p>
                  <p className="text-lg font-bold text-[#0F172A] mt-1">
                    {formatCurrency(computed.netRevenueExTax, currency)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[#64748B]">Cost of Goods Sold (COGS)</p>
                  <p className="text-lg font-bold text-[#DC2626] mt-1">
                    {formatCurrency(computed.cogs, currency)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[#64748B]">
                    {computed.itemsWithMissingCost > 0 ? 'Estimated Gross Profit' : 'Gross Profit'}
                  </p>
                  <p className="text-lg font-bold text-[#16A34A] mt-1">
                    {formatCurrency(computed.grossProfit, currency)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[#64748B]">
                    {computed.itemsWithMissingCost > 0 ? 'Estimated Net Profit' : 'Net Profit (After Expenses)'}
                  </p>
                  <p
                    className={`text-lg font-bold mt-1 ${
                      computed.estimatedNetProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {formatCurrency(computed.estimatedNetProfit, currency)}
                  </p>
                </Card>
              </div>
              <Card>
                <CardHeader title="Revenue vs Operating Expenses" />
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={computed.salesSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                      <Area type="monotone" dataKey="revenue" stroke="#16A34A" fill="#F0FDF4" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
