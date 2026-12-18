import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  IndianRupee,
  Package,
  Plus,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge, Button, Card, CardHeader, ErrorState, Skeleton, statusTone } from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { formatCurrency, formatDateTime, formatNumber } from '../../utils/formatters';

const CHART_COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#64748B', '#1D4ED8', '#DC2626'];

function getDateRange(preset, customStart, customEnd) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  switch (preset) {
    case 'today':
      return { start: startOfToday, end: endOfToday };
    case 'yesterday': {
      const yStart = new Date(startOfToday);
      yStart.setDate(yStart.getDate() - 1);
      const yEnd = new Date(yStart);
      yEnd.setHours(23, 59, 59, 999);
      return { start: yStart, end: yEnd };
    }
    case '7d': {
      const s = new Date(startOfToday);
      s.setDate(s.getDate() - 6);
      return { start: s, end: endOfToday };
    }
    case '30d': {
      const s = new Date(startOfToday);
      s.setDate(s.getDate() - 29);
      return { start: s, end: endOfToday };
    }
    case 'month':
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: endOfToday };
    case 'custom': {
      const s = customStart ? new Date(`${customStart}T00:00:00`) : startOfToday;
      const e = customEnd ? new Date(`${customEnd}T23:59:59`) : endOfToday;
      return { start: s, end: e };
    }
    default:
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: endOfToday };
  }
}

export default function DashboardPage() {
  const { organization, currentStore, currency } = useBusiness();
  const [datePreset, setDatePreset] = useState('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const { start, end } = useMemo(
    () => getDateRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard-data', organization?.id, currentStore?.id, start.toISOString(), end.toISOString()],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const orgId = organization.id;
      const storeId = currentStore?.id;
      const yearStart = new Date(new Date().getFullYear(), 0, 1).toISOString();

      let salesQ = supabase
        .from('sales')
        .select('id, invoice_number, grand_total, subtotal, tax_amount, discount_amount, payment_method, status, created_at, customer:customers(full_name)')
        .eq('organization_id', orgId)
        .gte('created_at', yearStart)
        .order('created_at', { ascending: false });
      if (storeId) salesQ = salesQ.eq('store_id', storeId);

      let itemsQ = supabase
        .from('sale_items')
        .select('product_id, product_name, quantity, cost_price, line_total, tax_amount, created_at, sale_id, product:products(category:categories(name))')
        .eq('organization_id', orgId)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString());

      let invQ = supabase
        .from('inventory')
        .select('quantity, product:products(id, name, sku, min_stock, is_active)')
        .eq('organization_id', orgId);
      if (storeId) invQ = invQ.eq('store_id', storeId);

      let purchasesQ = supabase
        .from('purchases')
        .select('id, purchase_number, total_amount, status, created_at, supplier:suppliers(name)')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(5);
      if (storeId) purchasesQ = purchasesQ.eq('store_id', storeId);

      const [salesRes, itemsRes, prodCountRes, custCountRes, invRes, purchRes] = await Promise.all([
        salesQ,
        itemsQ,
        supabase
          .from('products')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId)
          .eq('is_active', true),
        supabase
          .from('customers')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId)
          .eq('is_active', true),
        invQ,
        purchasesQ,
      ]);

      if (salesRes.error) throw salesRes.error;

      return {
        allYearSales: salesRes.data || [],
        rangeItems: itemsRes.data || [],
        totalProducts: prodCountRes.count || 0,
        totalCustomers: custCountRes.count || 0,
        inventory: invRes.data || [],
        recentPurchases: purchRes.data || [],
      };
    },
  });

  const analytics = useMemo(() => {
    if (!data) return null;
    const todayStr = new Date().toISOString().slice(0, 10);
    const validSalesYear = data.allYearSales.filter((s) => !['cancelled', 'refunded'].includes(s.status));
    const rangeSales = validSalesYear.filter((s) => {
      const d = new Date(s.created_at);
      return d >= start && d <= end;
    });

    const totalSales = rangeSales.reduce((sum, s) => sum + Number(s.grand_total || 0), 0);
    const todaysRevenue = validSalesYear
      .filter((s) => s.created_at.slice(0, 10) === todayStr)
      .reduce((sum, s) => sum + Number(s.grand_total || 0), 0);

    const validSaleIds = new Set(rangeSales.map((s) => s.id));
    const validItems = data.rangeItems.filter((i) => validSaleIds.has(i.sale_id));

    let estGrossProfit = 0;
    const prodMap = {};
    const catMap = {};
    validItems.forEach((item) => {
      const netRev = Number(item.line_total || 0) - Number(item.tax_amount || 0);
      const cogs = Number(item.cost_price || 0) * Number(item.quantity || 0);
      estGrossProfit += netRev - cogs;

      if (!prodMap[item.product_id]) {
        prodMap[item.product_id] = { name: item.product_name, revenue: 0, qty: 0 };
      }
      prodMap[item.product_id].revenue += Number(item.line_total || 0);
      prodMap[item.product_id].qty += Number(item.quantity || 0);

      const catName = item.product?.category?.name || 'Uncategorized';
      catMap[catName] = (catMap[catName] || 0) + Number(item.line_total || 0);
    });

    // Daily trend
    const dailyMap = {};
    rangeSales.forEach((s) => {
      const day = s.created_at.slice(0, 10);
      dailyMap[day] = (dailyMap[day] || 0) + Number(s.grand_total || 0);
    });
    const dailyTrend = Object.entries(dailyMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, revenue]) => ({ date: date.slice(5), revenue: Number(revenue.toFixed(2)) }));

    // Monthly sales
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyTotals = Array(12).fill(0);
    validSalesYear.forEach((s) => {
      const m = new Date(s.created_at).getMonth();
      monthlyTotals[m] += Number(s.grand_total || 0);
    });
    const monthlySales = months.map((m, i) => ({ month: m, revenue: Number(monthlyTotals[i].toFixed(2)) }));

    // Payment distribution
    const payMap = {};
    rangeSales.forEach((s) => {
      payMap[s.payment_method] = (payMap[s.payment_method] || 0) + Number(s.grand_total || 0);
    });
    const paymentDistribution = Object.entries(payMap).map(([name, value]) => ({
      name,
      value: Number(value.toFixed(2)),
    }));

    const lowStockAlerts = data.inventory
      .filter((i) => i.product?.is_active && Number(i.quantity) <= Number(i.product.min_stock))
      .sort((a, b) => Number(a.quantity) - Number(b.quantity));

    const bestSelling = Object.values(prodMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const categoryRevenue = Object.entries(catMap).map(([name, value]) => ({
      name,
      value: Number(value.toFixed(2)),
    }));

    return {
      totalSales,
      todaysRevenue,
      totalOrders: rangeSales.length,
      estGrossProfit,
      dailyTrend,
      monthlySales,
      bestSelling,
      categoryRevenue,
      paymentDistribution,
      lowStockAlerts,
      recentTransactions: data.allYearSales.slice(0, 6),
    };
  }, [data, start, end]);

  if (error) {
    return <ErrorState title="Failed to load dashboard" message={error.message} onRetry={refetch} />;
  }

  return (
    <div className="space-y-6">
      {/* Header + Date Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Dashboard Overview</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {currentStore ? `${currentStore.name} (${currentStore.code})` : 'All Stores'} • Live database metrics
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: '7d', label: 'Last 7 Days' },
            { id: '30d', label: 'Last 30 Days' },
            { id: 'month', label: 'This Month' },
            { id: 'custom', label: 'Custom' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setDatePreset(preset.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                datePreset === preset.id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              {preset.label}
            </button>
          ))}
          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-8 px-2 rounded-lg border border-[#E2E8F0] text-xs bg-white"
              />
              <span className="text-xs text-[#64748B]">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-8 px-2 rounded-lg border border-[#E2E8F0] text-xs bg-white"
              />
            </div>
          )}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <Link to="/app/pos">
          <Button size="sm" icon={ShoppingCart}>New POS Bill</Button>
        </Link>
        <Link to="/app/products">
          <Button variant="secondary" size="sm" icon={Plus}>Add Product</Button>
        </Link>
        <Link to="/app/purchases">
          <Button variant="secondary" size="sm" icon={Truck}>New Purchase</Button>
        </Link>
        <Link to="/app/expenses">
          <Button variant="secondary" size="sm" icon={Wallet}>Record Expense</Button>
        </Link>
      </div>

      {/* KPI Cards */}
      {isLoading || !analytics ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <Card key={i}>
              <Skeleton className="h-4 w-24 mb-3" />
              <Skeleton className="h-7 w-32" />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Total Sales (Selected Period)"
            value={formatCurrency(analytics.totalSales, currency)}
            icon={IndianRupee}
            tone="brand"
          />
          <KpiCard
            title="Today's Revenue"
            value={formatCurrency(analytics.todaysRevenue, currency)}
            icon={TrendingUp}
            tone="success"
          />
          <KpiCard
            title="Total Orders"
            value={formatNumber(analytics.totalOrders)}
            icon={Receipt}
            tone="brand"
          />
          <KpiCard
            title="Estimated Gross Profit"
            value={formatCurrency(analytics.estGrossProfit, currency)}
            subtitle="Net revenue minus COGS"
            icon={ArrowUpRight}
            tone="success"
          />
          <KpiCard
            title="Total Active Products"
            value={formatNumber(data.totalProducts)}
            icon={Package}
            tone="neutral"
          />
          <KpiCard
            title="Low Stock Items"
            value={formatNumber(analytics.lowStockAlerts.length)}
            icon={AlertTriangle}
            tone={analytics.lowStockAlerts.length > 0 ? 'warning' : 'success'}
          />
          <KpiCard
            title="Total Customers"
            value={formatNumber(data.totalCustomers)}
            icon={Users}
            tone="neutral"
          />
        </div>
      )}

      {/* Charts Row 1 */}
      <div className="grid lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2">
          <CardHeader title="Revenue Trend" subtitle="Daily sales over the selected date range" />
          <div className="h-64">
            {analytics?.dailyTrend?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.dailyTrend}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={2} fill="url(#revGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                No sales recorded in this date range yet.
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment Methods" subtitle="Revenue split by tender type" />
          <div className="h-64">
            {analytics?.paymentDistribution?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.paymentDistribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {analytics.paymentDistribution.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                No payment records in this period.
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid lg:grid-cols-3 gap-5">
        <Card>
          <CardHeader title="Monthly Sales" subtitle="Year-to-date monthly revenue" />
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.monthlySales || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                <Bar dataKey="revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Best-Selling Products" subtitle="Top 5 products by revenue" />
          <div className="h-60">
            {analytics?.bestSelling?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.bestSelling} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#64748B' }} />
                  <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 10, fill: '#0F172A' }} />
                  <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                  <Bar dataKey="revenue" fill="#16A34A" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                No product sales in selected range.
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Category-Wise Revenue" subtitle="Sales distribution by category" />
          <div className="h-60">
            {analytics?.categoryRevenue?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.categoryRevenue}
                    dataKey="value"
                    nameKey="name"
                    outerRadius={78}
                    label={({ name }) => name}
                  >
                    {analytics.categoryRevenue.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                No category sales in selected range.
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Bottom Operational Tables */}
      <div className="grid lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader
            title="Recent Transactions"
            action={
              <Link to="/app/sales" className="text-xs font-medium text-[#2563EB] hover:underline">
                View all
              </Link>
            }
          />
          {!analytics?.recentTransactions?.length ? (
            <p className="text-xs text-[#64748B] py-6 text-center">No sales recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {analytics.recentTransactions.map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A]">{tx.invoice_number}</p>
                    <p className="text-xs text-[#64748B] truncate">
                      {tx.customer?.full_name || 'Walk-in Customer'} • {formatDateTime(tx.created_at)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {formatCurrency(tx.grand_total, currency)}
                    </p>
                    <Badge tone={statusTone(tx.status)}>{tx.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Low Stock Alerts"
            action={
              <Link to="/app/inventory" className="text-xs font-medium text-[#2563EB] hover:underline">
                Manage stock
              </Link>
            }
          />
          {!analytics?.lowStockAlerts?.length ? (
            <p className="text-xs text-[#64748B] py-6 text-center">All products are above minimum stock levels.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {analytics.lowStockAlerts.slice(0, 6).map((item, i) => (
                <div key={i} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] truncate">{item.product?.name}</p>
                    <p className="text-xs text-[#64748B]">
                      SKU: {item.product?.sku} • Min: {item.product?.min_stock}
                    </p>
                  </div>
                  <Badge tone={Number(item.quantity) === 0 ? 'danger' : 'warning'}>
                    {Number(item.quantity)} left
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Recent Purchases */}
      <Card>
        <CardHeader
          title="Recent Purchases"
          action={
            <Link to="/app/purchases" className="text-xs font-medium text-[#2563EB] hover:underline">
              View purchases
            </Link>
          }
        />
        {!data?.recentPurchases?.length ? (
          <p className="text-xs text-[#64748B] py-4 text-center">No purchase orders created yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {data.recentPurchases.map((po) => (
              <div key={po.id} className="p-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A]">{po.purchase_number}</span>
                  <Badge tone={statusTone(po.status)}>{po.status}</Badge>
                </div>
                <p className="text-xs text-[#64748B] mt-1 truncate">{po.supplier?.name || 'Supplier'}</p>
                <p className="text-sm font-bold text-[#0F172A] mt-2">
                  {formatCurrency(po.total_amount, currency)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function KpiCard({ title, value, subtitle, icon: Icon, tone = 'brand' }) {
  const iconColors = {
    brand: 'bg-[#EFF6FF] text-[#2563EB]',
    success: 'bg-[#F0FDF4] text-[#16A34A]',
    warning: 'bg-[#FFFBEB] text-[#D97706]',
    neutral: 'bg-[#F1F5F9] text-[#475569]',
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-[#64748B]">{title}</p>
          <p className="text-xl font-bold text-[#0F172A] mt-1.5">{value}</p>
          {subtitle && <p className="text-[11px] text-[#64748B] mt-1">{subtitle}</p>}
        </div>
        <div className={`h-9 w-9 rounded-[10px] flex items-center justify-center shrink-0 ${iconColors[tone]}`}>
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
    </Card>
  );
}
