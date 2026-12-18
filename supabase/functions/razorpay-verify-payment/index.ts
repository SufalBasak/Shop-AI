import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

async function verifyHmacSha256(payload: string, secret: string, expectedSignature: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex === expectedSignature;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const {
      organizationId,
      planCode,
      billingCycle = 'monthly',
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = await req.json();

    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!keySecret) {
      return new Response(JSON.stringify({ error: 'Razorpay secret not configured' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const isValid = await verifyHmacSha256(
      `${razorpay_order_id}|${razorpay_payment_id}`,
      keySecret,
      razorpay_signature
    );

    if (!isValid) {
      return new Response(JSON.stringify({ error: 'Invalid payment signature' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: plan } = await adminClient
      .from('subscription_plans')
      .select('*')
      .eq('code', planCode)
      .single();

    if (!plan) {
      return new Response(JSON.stringify({ error: 'Plan not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const periodEnd = new Date();
    periodEnd.setDate(periodEnd.getDate() + (billingCycle === 'yearly' ? 365 : 30));

    const { data: sub, error: subErr } = await adminClient
      .from('subscriptions')
      .upsert(
        {
          organization_id: organizationId,
          plan_id: plan.id,
          status: 'active',
          billing_cycle: billingCycle,
          current_period_start: new Date().toISOString(),
          current_period_end: periodEnd.toISOString(),
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature,
          ai_queries_used: 0,
        },
        { onConflict: 'organization_id' }
      )
      .select('id')
      .single();

    if (subErr) throw subErr;

    const amountInr = billingCycle === 'yearly' ? Number(plan.price_yearly_inr) : Number(plan.price_monthly_inr);

    await adminClient.from('subscription_payments').upsert(
      {
        organization_id: organizationId,
        subscription_id: sub.id,
        plan_id: plan.id,
        amount_inr: amountInr,
        billing_cycle: billingCycle,
        razorpay_order_id,
        razorpay_payment_id,
        status: 'verified',
        verified_at: new Date().toISOString(),
      },
      { onConflict: 'razorpay_payment_id' }
    );

    await adminClient.from('audit_logs').insert({
      organization_id: organizationId,
      actor_id: user.id,
      action: 'subscription.upgraded',
      entity_type: 'subscription',
      entity_id: sub.id,
      new_data: { plan_code: planCode, billing_cycle: billingCycle, razorpay_payment_id },
    });

    return new Response(JSON.stringify({ verified: true, plan: plan.name, periodEnd }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
