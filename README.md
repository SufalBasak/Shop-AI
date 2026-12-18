# ShopAI — AI-Powered Multi-Tenant Retail Management SaaS

ShopAI is a production-oriented, multi-tenant retail ERP, POS billing, inventory ledger, and AI business analytics platform built with **React + Vite (JavaScript)**, **Tailwind CSS**, and **Supabase** (PostgreSQL, Auth, RLS, Storage, and Edge Functions).

---

## Architecture & Tech Stack

- **Frontend:** React 19, Vite 8, JavaScript (ES6+), React Router DOM, Tailwind CSS v4, Lucide React, Recharts, TanStack Query, React Hook Form + Zod, PapaParse (CSV), jsPDF + AutoTable (PDF), `html5-qrcode` (camera barcode scanner).
- **Backend:** Supabase (PostgreSQL, Authentication, Row Level Security, Storage, Edge Functions).
- **Payments & Messaging:** Razorpay Orders + HMAC verification + Webhooks, WhatsApp Business Cloud API (Edge Function), OpenAI-compatible LLM API (Edge Function).

---

## Database Schema & Migration Execution Order

All migrations are located in `supabase/migrations/` and must be executed sequentially in order:

1. `0001_extensions_and_core_rbac.sql` — Extensions, `profiles`, `organizations`, `stores`, `permissions`, `roles`, `role_permissions`, `organization_members`, `organization_member_stores`, and RLS helper functions (`is_super_admin`, `is_org_member`, `has_org_permission`, `has_store_access`).
2. `0002_catalog_and_inventory.sql` — `categories`, `products`, `product_variants`, `inventory`, and immutable `inventory_movements` ledger.
3. `0003_crm_suppliers_purchases_expenses.sql` — `suppliers`, `customers`, `purchases`, `purchase_items`, `expenses`.
4. `0004_pos_sales_invoices_payments_refunds.sql` — `sales`, `sale_items`, `payments`, `refunds`, `invoices`.
5. `0005_subscriptions_notifications_ai_audit_storage.sql` — `subscription_plans` (seeded with Free/Starter/Growth/Business/Enterprise), `subscriptions`, `subscription_payments`, `notifications`, `notification_preferences`, `ai_conversations`, `ai_messages`, `audit_logs`, and Storage buckets (`product-images`, `business-logos`, `expense-receipts`).
6. `0006_business_rpcs.sql` — Atomic `SECURITY DEFINER` RPCs: `onboard_business`, `adjust_inventory`, `transfer_inventory`, `receive_purchase`, `create_pos_sale`, `process_sale_refund`, `admin_get_platform_overview`.
7. `0007_rls_policies.sql` — Strict Row Level Security policies across all tables and storage buckets.
8. `0008_staff_and_admin_rpcs.sql` — Auto-linking staff invite trigger, `invite_staff_member`, `admin_list_businesses`, `admin_toggle_business_status`.

*(Optional)* `supabase/seed.sql` contains commented development seed helpers for manual testing after onboarding.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in your public Supabase & Razorpay keys:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_APP_URL=http://localhost:5173
VITE_RAZORPAY_KEY_ID=rzp_test_your_public_key_id
```

**Never put secret keys in `.env` or frontend code.** Set Edge Function secrets via Supabase CLI:

```bash
supabase secrets set \
  OPENAI_API_KEY=sk-... \
  LLM_MODEL=gpt-4o-mini \
  RAZORPAY_KEY_ID=rzp_test_... \
  RAZORPAY_KEY_SECRET=... \
  RAZORPAY_WEBHOOK_SECRET=... \
  WHATSAPP_API_URL=https://graph.facebook.com/v19.0 \
  WHATSAPP_PHONE_NUMBER_ID=... \
  WHATSAPP_ACCESS_TOKEN=...
```

---

## Supabase Setup Instructions

1. Create a new Supabase project at [supabase.com](https://supabase.com).
2. Run migrations `0001` through `0008` in order using `supabase db push` or the Supabase SQL Editor.
3. Deploy the 5 Edge Functions from `supabase/functions/`:
   - `ai-assistant`
   - `razorpay-create-order`
   - `razorpay-verify-payment`
   - `razorpay-webhook` (disable JWT verification on webhook endpoint so Razorpay can POST signed events)
   - `send-whatsapp-notification`
4. Configure Authentication redirect URLs in Supabase Dashboard -> Auth -> URL Configuration:
   - `http://localhost:5173/onboarding`
   - `http://localhost:5173/reset-password`
   - Your production URL equivalents.
5. To grant Super Admin access to a platform operator, run in SQL Editor:
   ```sql
   UPDATE public.profiles SET is_super_admin = TRUE WHERE email = 'your-admin@shopai.in';
   ```

---

## Local Development

```bash
npm install
npm run dev
```

Build and lint:

```bash
npm run lint
npm run build
```

---

## Production Deployment

1. Build static bundle with `npm run build` (outputs to `dist/`).
2. Deploy `dist/` to Vercel, Cloudflare Pages, or Netlify with SPA fallback routing (`/* -> /index.html`).
3. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_URL`, and `VITE_RAZORPAY_KEY_ID` in your hosting environment.
4. Configure Razorpay Dashboard webhook URL to point to:
   `https://<your-project-ref>.supabase.co/functions/v1/razorpay-webhook`
   and subscribe to `payment.captured`.
