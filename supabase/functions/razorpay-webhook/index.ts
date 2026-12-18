import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function verifyWebhookSignature(rawBody: string, secret: string, signature: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex === signature;
}

Deno.serve(async (req) => {
  try {
    const signature = req.headers.get('x-razorpay-signature') || '';
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return new Response('Webhook secret missing', { status: 503 });
    }

    const rawBody = await req.text();
    const valid = await verifyWebhookSignature(rawBody, webhookSecret, signature);
    if (!valid) {
      return new Response('Invalid signature', { status: 400 });
    }

    const event = JSON.parse(rawBody);
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    if (event.event === 'payment.captured') {
      const payment = event.payload?.payment?.entity;
      const notes = payment?.notes || {};
      if (notes.organization_id && notes.plan_id) {
        const periodEnd = new Date();
        periodEnd.setDate(periodEnd.getDate() + (notes.billing_cycle === 'yearly' ? 365 : 30));

        const { data: sub } = await adminClient
          .from('subscriptions')
          .upsert(
            {
              organization_id: notes.organization_id,
              plan_id: notes.plan_id,
              status: 'active',
              billing_cycle: notes.billing_cycle || 'monthly',
              current_period_start: new Date().toISOString(),
              current_period_end: periodEnd.toISOString(),
              razorpay_order_id: payment.order_id,
              razorpay_payment_id: payment.id,
            },
            { onConflict: 'organization_id' }
          )
          .select('id')
          .single();

        if (sub) {
          await adminClient.from('subscription_payments').upsert(
            {
              organization_id: notes.organization_id,
              subscription_id: sub.id,
              plan_id: notes.plan_id,
              amount_inr: Number(payment.amount || 0) / 100,
              billing_cycle: notes.billing_cycle || 'monthly',
              razorpay_order_id: payment.order_id,
              razorpay_payment_id: payment.id,
              status: 'verified',
              verified_at: new Date().toISOString(),
            },
            { onConflict: 'razorpay_payment_id' }
          );
        }
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});
