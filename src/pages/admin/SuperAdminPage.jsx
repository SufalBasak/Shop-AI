import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Building2, IndianRupee, ShieldCheck, Store, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  ErrorState,
  Skeleton,
  Tabs,
  statusTone,
  useToast,
} from '../../components/common';
import { supabase } from '../../integrations/supabase/client';
import { formatDate, formatDateTime } from '../../utils/formatters';

export default function SuperAdminPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState('businesses');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['super-admin-panel'],
    queryFn: async () => {
      const [overviewRes, bizRes, plansRes, logsRes] = await Promise.all([
        supabase.rpc('admin_get_platform_overview'),
        supabase.rpc('admin_list_businesses'),
        supabase.from('subscription_plans').select('*').order('sort_order'),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      if (overviewRes.error) throw overviewRes.error;
      if (bizRes.error) throw bizRes.error;
      return {
        overview: overviewRes.data,
        businesses: bizRes.data || [],
        plans: plansRes.data || [],
        logs: logsRes.data || [],
      };
    },
  });

  const toggleBizMutation = useMutation({
    mutationFn: async ({ orgId, nextActive }) => {
      const { error: err } = await supabase.rpc('admin_toggle_business_status', {
        p_org_id: orgId,
        p_is_active: nextActive,
      });
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-panel'] });
      toast.success('Business status updated');
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  if (isLoading) return <div className="p-8"><Skeleton className="h-64 w-full" /></div>;
  if (error) return <div className="p-8"><ErrorState title="Super Admin access denied or failed" message={error.message} onRetry={refetch} /></div>;

  const { overview, businesses, plans, logs } = data;

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-4 sm:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-[10px] bg-[#2563EB] text-white flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F172A]">ShopAI Platform Super Admin</h1>
              <p className="text-xs text-[#64748B]">Multi-tenant platform governance, plans, and audit trails</p>
            </div>
          </div>
          <Link to="/app">
            <Button variant="secondary" size="sm" icon={ArrowLeft}>
              Back to Workspace
            </Button>
          </Link>
        </div>

        {/* Platform KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Registered Businesses</span>
              <Building2 className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p className="text-2xl font-bold text-[#0F172A] mt-2">{overview.total_businesses}</p>
          </Card>
          <Card>
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Active Users</span>
              <Users className="h-4 w-4 text-[#16A34A]" />
            </div>
            <p className="text-2xl font-bold text-[#0F172A] mt-2">{overview.total_users}</p>
          </Card>
          <Card>
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Total Stores</span>
              <Store className="h-4 w-4 text-[#F59E0B]" />
            </div>
            <p className="text-2xl font-bold text-[#0F172A] mt-2">{overview.total_stores}</p>
          </Card>
          <Card>
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Subscription Revenue</span>
              <IndianRupee className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p className="text-2xl font-bold text-[#0F172A] mt-2">
              ₹{Number(overview.subscription_revenue_inr || 0).toLocaleString('en-IN')}
            </p>
          </Card>
        </div>

        <Tabs
          activeTab={tab}
          onChange={setTab}
          tabs={[
            { id: 'businesses', label: 'Businesses', count: businesses.length },
            { id: 'plans', label: 'Plans & Distribution', count: plans.length },
            { id: 'logs', label: 'System Audit Logs', count: logs.length },
          ]}
        />

        {tab === 'businesses' && (
          <DataTable
            data={businesses}
            searchPlaceholder="Search businesses or owners..."
            searchKeys={['name', 'owner_email', 'category', 'city']}
            columns={[
              {
                key: 'name',
                label: 'Business',
                render: (r) => (
                  <div>
                    <p className="font-medium text-[#0F172A]">{r.name}</p>
                    <p className="text-xs text-[#64748B]">{r.category} • {r.city || '—'}</p>
                  </div>
                ),
              },
              {
                key: 'owner_name',
                label: 'Owner',
                render: (r) => (
                  <div>
                    <p className="text-sm">{r.owner_name}</p>
                    <p className="text-xs text-[#64748B]">{r.owner_email}</p>
                  </div>
                ),
              },
              { key: 'stores_count', label: 'Stores', align: 'right' },
              { key: 'staff_count', label: 'Staff', align: 'right' },
              {
                key: 'plan_name',
                label: 'Plan',
                render: (r) => <Badge tone="brand">{r.plan_name || 'Free'}</Badge>,
              },
              {
                key: 'is_active',
                label: 'Status',
                render: (r) => (
                  <Badge tone={r.is_active ? 'success' : 'danger'}>{r.is_active ? 'Active' : 'Suspended'}</Badge>
                ),
              },
              {
                key: 'created_at',
                label: 'Joined',
                render: (r) => formatDate(r.created_at),
              },
              {
                key: 'actions',
                label: 'Actions',
                align: 'right',
                render: (r) => (
                  <Button
                    size="sm"
                    variant={r.is_active ? 'danger' : 'primary'}
                    onClick={() => toggleBizMutation.mutate({ orgId: r.id, nextActive: !r.is_active })}
                  >
                    {r.is_active ? 'Suspend' : 'Activate'}
                  </Button>
                ),
              },
            ]}
          />
        )}

        {tab === 'plans' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((p) => {
              const stat = (overview.plan_distribution || []).find((d) => d.plan_code === p.code);
              return (
                <Card key={p.id}>
                  <CardHeader
                    title={p.name}
                    subtitle={`Monthly: ₹${p.price_monthly_inr} • Yearly: ₹${p.price_yearly_inr}`}
                    action={<Badge tone="brand">{stat?.count ?? 0} active</Badge>}
                  />
                  <div className="text-xs text-[#475569] space-y-1">
                    <p>Max Stores: {p.max_stores}</p>
                    <p>Max Products: {p.max_products}</p>
                    <p>Max Staff: {p.max_staff}</p>
                    <p>AI Queries / mo: {p.max_ai_queries_monthly}</p>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {tab === 'logs' && (
          <DataTable
            data={logs}
            searchPlaceholder="Search audit actions..."
            searchKeys={['action', 'entity_type']}
            columns={[
              { key: 'created_at', label: 'Time', render: (r) => formatDateTime(r.created_at) },
              { key: 'action', label: 'Action', render: (r) => <Badge tone={statusTone('brand')}>{r.action}</Badge> },
              { key: 'entity_type', label: 'Entity' },
              {
                key: 'new_data',
                label: 'Payload',
                render: (r) => (
                  <code className="text-[11px] text-[#64748B] block max-w-md truncate">
                    {JSON.stringify(r.new_data)}
                  </code>
                ),
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
