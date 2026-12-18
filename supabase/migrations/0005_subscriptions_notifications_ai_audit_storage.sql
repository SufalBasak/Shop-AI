-- Migration 0005: Subscriptions, Notifications, AI Assistant, Audit Logs, and Storage
-- Execution Order: 5

-- 1. SUBSCRIPTION PLANS (Configurable limits)
CREATE TABLE public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  price_monthly_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price_yearly_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  max_stores INTEGER NOT NULL DEFAULT 1,
  max_products INTEGER NOT NULL DEFAULT 100,
  max_staff INTEGER NOT NULL DEFAULT 2,
  max_ai_queries_monthly INTEGER NOT NULL DEFAULT 10,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_subscription_plans_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.subscription_plans (
  code, name, description, price_monthly_inr, price_yearly_inr,
  max_stores, max_products, max_staff, max_ai_queries_monthly, features, sort_order
) VALUES
  (
    'free', 'Free', 'For solo shop owners getting started with digital billing',
    0, 0, 1, 100, 2, 10,
    '["1 Store location", "Up to 100 products", "Basic POS billing & PDF invoices", "Basic dashboard"]'::jsonb,
    1
  ),
  (
    'starter', 'Starter', 'For growing retail shops needing inventory & sales tracking',
    999, 9990, 1, 1500, 5, 100,
    '["1 Store location", "Up to 1,500 products", "Inventory ledger & low-stock alerts", "Sales & GST reports", "CSV import & export"]'::jsonb,
    2
  ),
  (
    'growth', 'Growth', 'For multi-staff businesses scaling operations with AI',
    2499, 24990, 3, 10000, 15, 500,
    '["Up to 3 Store locations", "Up to 10,000 products", "Staff roles & permissions", "Advanced analytics & profit reports", "500 ShopAI Assistant queries/mo"]'::jsonb,
    3
  ),
  (
    'business', 'Business', 'For multi-store retail chains & wholesalers',
    5999, 59990, 15, 100000, 75, 2500,
    '["Up to 15 Store locations", "Up to 100,000 products", "Inter-store stock transfers", "WhatsApp Business notifications", "2,500 ShopAI Assistant queries/mo"]'::jsonb,
    4
  ),
  (
    'enterprise', 'Enterprise', 'Custom limits, dedicated onboarding & custom integrations',
    14999, 149990, 999, 1000000, 999, 25000,
    '["Unlimited stores & SKUs", "Custom RBAC & audit exports", "Dedicated account support", "Custom ERP/WhatsApp webhooks"]'::jsonb,
    5
  )
ON CONFLICT (code) DO NOTHING;

-- 2. ORGANIZATION SUBSCRIPTIONS
CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN (
    'active', 'trialing', 'past_due', 'cancelled', 'expired'
  )),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly')),
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  razorpay_signature TEXT,
  razorpay_subscription_id TEXT,
  ai_queries_used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Billing history table for Razorpay verified payments
CREATE TABLE public.subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  amount_inr NUMERIC(12, 2) NOT NULL,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly',
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'verified' CHECK (status IN ('pending', 'verified', 'failed')),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sub_payments_org_id ON public.subscription_payments(organization_id, created_at DESC);

-- 3. NOTIFICATIONS & PREFERENCES
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (
    'low_stock', 'out_of_stock', 'new_sale', 'purchase_received', 'subscription_expiry', 'system'
  )),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'danger', 'success')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  whatsapp_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_org_created ON public.notifications(organization_id, created_at DESC);
CREATE INDEX idx_notifications_unread ON public.notifications(organization_id, is_read) WHERE is_read = FALSE;

CREATE TABLE public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  low_stock_alert BOOLEAN NOT NULL DEFAULT TRUE,
  out_of_stock_alert BOOLEAN NOT NULL DEFAULT TRUE,
  new_sale_alert BOOLEAN NOT NULL DEFAULT FALSE,
  purchase_received_alert BOOLEAN NOT NULL DEFAULT TRUE,
  subscription_alert BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id)
);

CREATE TRIGGER trg_notif_prefs_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. AI ASSISTANT CONVERSATIONS & MESSAGES
CREATE TABLE public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Business Analysis',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_conversations_org_user ON public.ai_conversations(organization_id, user_id, updated_at DESC);
CREATE TRIGGER trg_ai_conversations_updated_at
  BEFORE UPDATE ON public.ai_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_messages_conv_id ON public.ai_messages(conversation_id, created_at ASC);

-- 5. AUDIT LOGS (Immutable security & business audit trail)
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_org_created ON public.audit_logs(organization_id, created_at DESC);

-- 6. SUPABASE STORAGE BUCKETS
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('product-images', 'product-images', TRUE),
  ('business-logos', 'business-logos', TRUE),
  ('expense-receipts', 'expense-receipts', FALSE)
ON CONFLICT (id) DO NOTHING;
