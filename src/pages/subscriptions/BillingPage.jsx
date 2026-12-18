import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ErrorState,
  Skeleton,
  statusTone,
  useToast,
} from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { formatDate } from '../../utils/formatters';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function BillingPage() {
  const { user, profile } = useAuth();
  const { organization, subscription, stores, refreshBusiness } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [yearly, setYearly] = useState(false);
  const [upgradingCode, setUpgradingCode] = useState(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['billing-overview', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const [plansRes, historyRes, prodCountRes, staffCountRes] = await Promise.all([
        supabase.from('subscription_plans').select('*').eq('is_active', true).order('sort_order'),
        supabase
          .from('subscription_payments')
          .select('*, plan:subscription_plans(name)')
          .eq('organization_id', organization.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('products')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', organization.id),
        supabase
          .from('organization_members')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', organization.id)
          .eq('is_active', true),
      ]);
      if (plansRes.error) throw plansRes.error;
      return {
        plans: plansRes.data || [],
        history: historyRes.data || [],
        productsCount: prodCountRes.count || 0,
        staffCount: staffCountRes.count || 0,
      };
    },
  });

  const handleUpgrade = async (plan) => {
    setUpgradingCode(plan.code);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error('Unable to load Razorpay Checkout SDK');

      const billingCycle = yearly ? 'yearly' : 'monthly';
      const { data: orderRes, error: orderErr } = await supabase.functions.invoke('razorpay-create-order', {
        body: {
          organizationId: organization.id,
          planCode: plan.code,
          billingCycle,
        },
      });
      if (orderErr) throw new Error(orderErr.message);
      if (orderRes?.error) throw new Error(orderRes.error);

      const options = {
        key: orderRes.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: orderRes.amount,
        currency: orderRes.currency,
        name: 'ShopAI Retail SaaS',
        description: `${plan.name} Plan (${billingCycle})`,
        order_id: orderRes.orderId,
        prefill: {
          name: profile?.full_name || organization.name,
          email: user?.email || organization.business_email,
          contact: organization.phone || '',
        },
        handler: async (response) => {
          try {
            const { data: verifyRes, error: verifyErr } = await supabase.functions.invoke(
              'razorpay-verify-payment',
              {
                body: {
                  organizationId: organization.id,
                  planCode: plan.code,
                  billingCycle,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                },
              }
            );
            if (verifyErr || verifyRes?.error) {
              throw new Error(verifyRes?.error || verifyErr?.message);
            }
            await refreshBusiness();
            queryClient.invalidateQueries({ queryKey: ['billing-overview'] });
            toast.success('Subscription activated', `Upgraded to ${plan.name} plan.`);
          } catch (err) {
            toast.error('Payment verification failed', err.message);
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (err) {
      toast.error('Upgrade unavailable', err.message);
    } finally {
      setUpgradingCode(null);
    }
  };

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (error) return <ErrorState title="Unable to load billing" message={error.message} onRetry={refetch} />;

  const currentPlan = subscription?.plan;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Subscription & Billing</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Manage your ShopAI plan, usage quotas, and Razorpay verified invoices
        </p>
      </div>

      {/* Current Plan & Usage */}
      <div className="grid lg:grid-cols-3 gap-5">
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B]">Current Plan</span>
            <Badge tone={statusTone(subscription?.status || 'active')}>
              {subscription?.status || 'active'}
            </Badge>
          </div>
          <p className="text-2xl font-bold text-[#0F172A] mt-2">{currentPlan?.name || 'Free'}</p>
          <p className="text-xs text-[#64748B] mt-1">
            Cycle: {subscription?.billing_cycle || 'monthly'} • Renews:{' '}
            {formatDate(subscription?.current_period_end)}
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Plan Usage" subtitle="Live resource utilization against database limits" />
          <div className="grid sm:grid-cols-4 gap-4 text-xs">
            <UsageStat label="Stores" used={stores.length} max={currentPlan?.max_stores ?? 1} />
            <UsageStat label="Products" used={data.productsCount} max={currentPlan?.max_products ?? 100} />
            <UsageStat label="Staff" used={data.staffCount} max={currentPlan?.max_staff ?? 2} />
            <UsageStat
              label="AI Queries / mo"
              used={subscription?.ai_queries_used ?? 0}
              max={currentPlan?.max_ai_queries_monthly ?? 10}
            />
          </div>
        </Card>
      </div>

      {/* Upgrade Plans */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#0F172A]">Available Plans</h2>
          <div className="inline-flex p-1 rounded-lg bg-white border border-[#E2E8F0] text-xs">
            <button
              type="button"
              onClick={() => setYearly(false)}
              className={`px-3 py-1 rounded-md cursor-pointer ${!yearly ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'}`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setYearly(true)}
              className={`px-3 py-1 rounded-md cursor-pointer ${yearly ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'}`}
            >
              Yearly
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {data.plans.map((plan) => {
            const isCurrent = currentPlan?.code === plan.code;
            const price = yearly ? Number(plan.price_yearly_inr) : Number(plan.price_monthly_inr);
            return (
              <Card
                key={plan.id}
                className={`flex flex-col justify-between ${
                  isCurrent ? 'border-[#2563EB] ring-1 ring-[#2563EB]' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#0F172A]">{plan.name}</h3>
                    {isCurrent && <Badge tone="brand">Current</Badge>}
                  </div>
                  <p className="text-xl font-bold text-[#0F172A] mt-3">
                    ₹{price.toLocaleString('en-IN')}
                    <span className="text-xs font-normal text-[#64748B]">{yearly ? '/yr' : '/mo'}</span>
                  </p>
                  <ul className="mt-4 space-y-2 text-xs text-[#475569]">
                    {(plan.features || []).map((f) => (
                      <li key={f} className="flex items-start gap-1.5">
                        <Check className="h-3.5 w-3.5 text-[#16A34A] mt-0.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-5">
                  {isCurrent ? (
                    <Button variant="secondary" size="sm" className="w-full" disabled>
                      Active Plan
                    </Button>
                  ) : price === 0 ? (
                    <Button variant="secondary" size="sm" className="w-full" disabled>
                      Base Tier
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full"
                      icon={Sparkles}
                      loading={upgradingCode === plan.code}
                      onClick={() => handleUpgrade(plan)}
                    >
                      Upgrade
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Billing History */}
      <Card>
        <CardHeader title="Billing & Payment History" subtitle="Server-verified Razorpay transactions" />
        {data.history.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#64748B]">
            <CreditCard className="h-6 w-6 mx-auto mb-2 text-[#94A3B8]" />
            No subscription payments recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2">Date</th>
                  <th className="py-2">Plan</th>
                  <th className="py-2">Payment ID</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5">{formatDate(h.created_at)}</td>
                    <td className="py-2.5 font-medium">{h.plan?.name} ({h.billing_cycle})</td>
                    <td className="py-2.5 font-mono text-[#64748B]">{h.razorpay_payment_id}</td>
                    <td className="py-2.5 text-right font-semibold">₹{Number(h.amount_inr).toLocaleString('en-IN')}</td>
                    <td className="py-2.5 text-right">
                      <Badge tone={statusTone(h.status)}>{h.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function UsageStat({ label, used, max }) {
  const pct = Math.min(100, Math.round((used / Math.max(1, max)) * 100));
  return (
    <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
      <p className="text-[#64748B]">{label}</p>
      <p className="text-sm font-bold text-[#0F172A] mt-1">
        {used} / {max}
      </p>
      <div className="mt-2 h-1.5 w-full bg-[#E2E8F0] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${pct >= 90 ? 'bg-[#DC2626]' : 'bg-[#2563EB]'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
