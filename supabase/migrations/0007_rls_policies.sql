-- Migration 0007: Comprehensive Row Level Security (RLS) Policies & Storage Security
-- Execution Order: 7

-- Enable RLS on every table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_member_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- PROFILES: users see own profile, org co-members, or super admin; cannot self-promote is_super_admin
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT
  USING (
    id = auth.uid()
    OR public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.organization_members om1
      JOIN public.organization_members om2 ON om1.organization_id = om2.organization_id
      WHERE om1.user_id = auth.uid() AND om2.user_id = profiles.id
    )
  );

CREATE POLICY "profiles_update_self" ON public.profiles FOR UPDATE
  USING (id = auth.uid() OR public.is_super_admin())
  WITH CHECK (
    (id = auth.uid() AND is_super_admin = (SELECT p.is_super_admin FROM public.profiles p WHERE p.id = auth.uid()))
    OR public.is_super_admin()
  );

-- PERMISSIONS & SUBSCRIPTION PLANS (Read-only for authenticated users; super admin manages plans)
CREATE POLICY "permissions_read" ON public.permissions FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "subscription_plans_public_read" ON public.subscription_plans FOR SELECT
  USING (is_active = TRUE OR public.is_super_admin());

CREATE POLICY "subscription_plans_admin_write" ON public.subscription_plans FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- ORGANIZATIONS
CREATE POLICY "organizations_select" ON public.organizations FOR SELECT
  USING (public.is_org_member(id) OR owner_id = auth.uid() OR public.is_super_admin());

CREATE POLICY "organizations_update" ON public.organizations FOR UPDATE
  USING (public.has_org_permission(id, 'manage_settings') OR public.is_super_admin())
  WITH CHECK (public.has_org_permission(id, 'manage_settings') OR public.is_super_admin());

-- STORES
CREATE POLICY "stores_select" ON public.stores FOR SELECT
  USING (public.is_org_member(organization_id) OR public.is_super_admin());

CREATE POLICY "stores_insert" ON public.stores FOR INSERT
  WITH CHECK (public.has_org_permission(organization_id, 'manage_stores'));

CREATE POLICY "stores_update" ON public.stores FOR UPDATE
  USING (public.has_org_permission(organization_id, 'manage_stores'))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_stores'));

CREATE POLICY "stores_delete" ON public.stores FOR DELETE
  USING (public.has_org_permission(organization_id, 'manage_stores'));

-- ROLES & ROLE PERMISSIONS (Strictly guarded by manage_staff; owner role cannot be modified by non-owners)
CREATE POLICY "roles_select" ON public.roles FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "roles_write" ON public.roles FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_staff') AND slug <> 'owner')
  WITH CHECK (public.has_org_permission(organization_id, 'manage_staff') AND slug <> 'owner');

CREATE POLICY "role_permissions_select" ON public.role_permissions FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.roles r
    WHERE r.id = role_permissions.role_id AND public.is_org_member(r.organization_id)
  ));

CREATE POLICY "role_permissions_write" ON public.role_permissions FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.roles r
    WHERE r.id = role_permissions.role_id
      AND r.slug <> 'owner'
      AND public.has_org_permission(r.organization_id, 'manage_staff')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.roles r
    WHERE r.id = role_permissions.role_id
      AND r.slug <> 'owner'
      AND public.has_org_permission(r.organization_id, 'manage_staff')
  ));

-- ORGANIZATION MEMBERS & STORE ASSIGNMENTS
CREATE POLICY "org_members_select" ON public.organization_members FOR SELECT
  USING (public.is_org_member(organization_id) OR user_id = auth.uid() OR public.is_super_admin());

CREATE POLICY "org_members_insert" ON public.organization_members FOR INSERT
  WITH CHECK (public.has_org_permission(organization_id, 'manage_staff'));

CREATE POLICY "org_members_update" ON public.organization_members FOR UPDATE
  USING (public.has_org_permission(organization_id, 'manage_staff') OR public.is_super_admin())
  WITH CHECK (public.has_org_permission(organization_id, 'manage_staff') OR public.is_super_admin());

CREATE POLICY "org_members_delete" ON public.organization_members FOR DELETE
  USING (public.has_org_permission(organization_id, 'manage_staff') AND user_id <> auth.uid());

CREATE POLICY "org_member_stores_select" ON public.organization_member_stores FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.id = organization_member_stores.member_id AND public.is_org_member(om.organization_id)
  ));

CREATE POLICY "org_member_stores_write" ON public.organization_member_stores FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.id = organization_member_stores.member_id
      AND public.has_org_permission(om.organization_id, 'manage_staff')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.id = organization_member_stores.member_id
      AND public.has_org_permission(om.organization_id, 'manage_staff')
  ));

-- CATEGORIES, PRODUCTS, VARIANTS
CREATE POLICY "categories_select" ON public.categories FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "categories_write" ON public.categories FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_products'))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_products'));

CREATE POLICY "products_select" ON public.products FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "products_write" ON public.products FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_products'))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_products'));

CREATE POLICY "product_variants_select" ON public.product_variants FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "product_variants_write" ON public.product_variants FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_products'))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_products'));

-- INVENTORY & MOVEMENTS (Mutations go through adjust_inventory/POS RPCs; movements are strictly read+insert only)
CREATE POLICY "inventory_select" ON public.inventory FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

CREATE POLICY "inventory_movements_select" ON public.inventory_movements FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

-- SUPPLIERS & CUSTOMERS
CREATE POLICY "suppliers_select" ON public.suppliers FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "suppliers_write" ON public.suppliers FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_purchases'))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_purchases'));

CREATE POLICY "customers_select" ON public.customers FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "customers_write" ON public.customers FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_customers') OR public.has_org_permission(organization_id, 'create_sales'))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_customers') OR public.has_org_permission(organization_id, 'create_sales'));

-- PURCHASES & PURCHASE ITEMS
CREATE POLICY "purchases_select" ON public.purchases FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

CREATE POLICY "purchases_write" ON public.purchases FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_purchases') AND public.has_store_access(organization_id, store_id))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_purchases') AND public.has_store_access(organization_id, store_id));

CREATE POLICY "purchase_items_select" ON public.purchase_items FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "purchase_items_write" ON public.purchase_items FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_purchases'))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_purchases'));

-- EXPENSES
CREATE POLICY "expenses_select" ON public.expenses FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

CREATE POLICY "expenses_write" ON public.expenses FOR ALL
  USING (public.has_org_permission(organization_id, 'manage_expenses') AND public.has_store_access(organization_id, store_id))
  WITH CHECK (public.has_org_permission(organization_id, 'manage_expenses') AND public.has_store_access(organization_id, store_id));

-- SALES, SALE ITEMS, PAYMENTS, REFUNDS, INVOICES (Never allow DELETE on financial history)
CREATE POLICY "sales_select" ON public.sales FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

CREATE POLICY "sale_items_select" ON public.sale_items FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "payments_select" ON public.payments FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

CREATE POLICY "refunds_select" ON public.refunds FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

CREATE POLICY "invoices_select" ON public.invoices FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_store_access(organization_id, store_id));

-- SUBSCRIPTIONS & PAYMENTS (Read by org members; mutations only via verified Edge Function / Super Admin)
CREATE POLICY "subscriptions_select" ON public.subscriptions FOR SELECT
  USING (public.is_org_member(organization_id) OR public.is_super_admin());

CREATE POLICY "subscriptions_admin_update" ON public.subscriptions FOR UPDATE
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE POLICY "subscription_payments_select" ON public.subscription_payments FOR SELECT
  USING (public.is_org_member(organization_id) OR public.is_super_admin());

-- NOTIFICATIONS & PREFERENCES
CREATE POLICY "notifications_select" ON public.notifications FOR SELECT
  USING (public.is_org_member(organization_id));

CREATE POLICY "notifications_update_read" ON public.notifications FOR UPDATE
  USING (public.is_org_member(organization_id))
  WITH CHECK (public.is_org_member(organization_id));

CREATE POLICY "notif_prefs_all" ON public.notification_preferences FOR ALL
  USING (user_id = auth.uid() AND public.is_org_member(organization_id))
  WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));

-- AI CONVERSATIONS & MESSAGES
CREATE POLICY "ai_conversations_all" ON public.ai_conversations FOR ALL
  USING (user_id = auth.uid() AND public.is_org_member(organization_id))
  WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));

CREATE POLICY "ai_messages_select" ON public.ai_messages FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.ai_conversations c
    WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid()
  ));

CREATE POLICY "ai_messages_insert" ON public.ai_messages FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.ai_conversations c
    WHERE c.id = ai_messages.conversation_id AND c.user_id = auth.uid() AND public.is_org_member(c.organization_id)
  ));

-- AUDIT LOGS (Read-only for org owners/admins and super admins)
CREATE POLICY "audit_logs_select" ON public.audit_logs FOR SELECT
  USING (
    public.is_super_admin()
    OR (organization_id IS NOT NULL AND public.has_org_permission(organization_id, 'manage_settings'))
  );

-- STORAGE POLICIES
CREATE POLICY "storage_public_images_read" ON storage.objects FOR SELECT
  USING (bucket_id IN ('product-images', 'business-logos'));

CREATE POLICY "storage_org_upload" ON storage.objects FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND bucket_id IN ('product-images', 'business-logos', 'expense-receipts')
  );

CREATE POLICY "storage_receipts_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'expense-receipts' AND auth.uid() IS NOT NULL);
