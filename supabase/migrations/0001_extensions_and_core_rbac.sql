-- Migration 0001: Extensions, Profiles, Organizations, Stores, RBAC, and Onboarding RPC
-- Execution Order: 1

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. PROFILES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT UNIQUE,
  phone TEXT,
  avatar_url TEXT,
  is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(public.profiles.full_name, EXCLUDED.full_name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. ORGANIZATIONS (Multi-tenant root)
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  business_email TEXT NOT NULL,
  phone TEXT,
  category TEXT NOT NULL CHECK (category IN (
    'Grocery', 'Supermarket', 'Clothing', 'Electronics',
    'Pharmacy', 'Wholesale', 'General Retail', 'Other'
  )),
  country TEXT NOT NULL DEFAULT 'India',
  state TEXT,
  city TEXT,
  address TEXT,
  gstin TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  logo_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_organizations_owner_id ON public.organizations(owner_id);
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. STORES
CREATE TABLE public.stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  country TEXT DEFAULT 'India',
  gstin TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  invoice_sequence INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE INDEX idx_stores_org_id ON public.stores(organization_id);
CREATE TRIGGER trg_stores_updated_at
  BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. PERMISSIONS & ROLES
CREATE TABLE public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  module TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.permissions (code, name, module, description) VALUES
  ('view_dashboard', 'View Dashboard', 'dashboard', 'Access business overview KPIs and charts'),
  ('create_sales', 'Create Sales & POS Billing', 'pos', 'Create POS bills and collect payments'),
  ('cancel_sales', 'Cancel Sales & Process Refunds', 'sales', 'Cancel invoices and issue customer refunds'),
  ('view_sales', 'View Sales & Invoices', 'sales', 'View invoices and payment records'),
  ('manage_products', 'Manage Products & Categories', 'products', 'Create, edit, import, and archive products'),
  ('manage_inventory', 'Manage Inventory & Transfers', 'inventory', 'Adjust stock levels and transfer stock between stores'),
  ('manage_purchases', 'Manage Purchases & Suppliers', 'purchases', 'Create purchase orders, receive stock, manage suppliers'),
  ('manage_customers', 'Manage Customers', 'customers', 'Create and edit customer profiles'),
  ('manage_expenses', 'Manage Expenses', 'expenses', 'Record and categorize business expenses'),
  ('view_reports', 'View Financial Reports & Analytics', 'reports', 'Access profit, sales, valuation, and analytics reports'),
  ('use_ai_assistant', 'Use ShopAI Assistant', 'ai', 'Ask AI assistant questions about business data'),
  ('manage_stores', 'Manage Stores', 'stores', 'Create, edit, and archive store locations'),
  ('manage_staff', 'Manage Staff & Roles', 'staff', 'Invite staff, assign stores, and configure roles'),
  ('manage_subscription', 'Manage Subscription & Billing', 'billing', 'Upgrade plans and manage organization settings'),
  ('manage_settings', 'Manage Business Settings', 'settings', 'Update organization profile and integrations')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, slug)
);

CREATE INDEX idx_roles_org_id ON public.roles(organization_id);
CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_id, permission_id)
);

CREATE INDEX idx_role_permissions_role_id ON public.role_permissions(role_id);

-- 5. ORGANIZATION MEMBERS & STORE ASSIGNMENTS
CREATE TABLE public.organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_email TEXT,
  full_name TEXT,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  all_stores BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'disabled')),
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_org_members_org_user
  ON public.organization_members(organization_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE INDEX idx_org_members_user_id ON public.organization_members(user_id);
CREATE INDEX idx_org_members_org_id ON public.organization_members(organization_id);

CREATE TRIGGER trg_org_members_updated_at
  BEFORE UPDATE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.organization_member_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.organization_members(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (member_id, store_id)
);

-- 6. SECURITY HELPER FUNCTIONS (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_super_admin FROM public.profiles WHERE id = auth.uid()),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.is_active = TRUE
      AND om.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_permission(p_org_id UUID, p_perm_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.roles r ON r.id = om.role_id
    LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
    LEFT JOIN public.permissions p ON p.id = rp.permission_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.is_active = TRUE
      AND om.status = 'active'
      AND (r.slug = 'owner' OR p.code = p_perm_code)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_store_access(p_org_id UUID, p_store_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.stores s ON s.organization_id = om.organization_id AND s.id = p_store_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.is_active = TRUE
      AND om.status = 'active'
      AND (
        om.all_stores = TRUE
        OR EXISTS (
          SELECT 1
          FROM public.organization_member_stores oms
          WHERE oms.member_id = om.id AND oms.store_id = p_store_id
        )
      )
  );
$$;

-- Seed default roles for a newly created organization
CREATE OR REPLACE FUNCTION public.seed_organization_roles(p_org_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_role_id UUID;
  v_admin_role_id UUID;
  v_manager_role_id UUID;
  v_cashier_role_id UUID;
  v_inv_role_id UUID;
  v_acc_role_id UUID;
BEGIN
  INSERT INTO public.roles (organization_id, name, slug, description, is_system)
  VALUES (p_org_id, 'Owner', 'owner', 'Full access across all stores, billing, and settings', TRUE)
  RETURNING id INTO v_owner_role_id;

  INSERT INTO public.roles (organization_id, name, slug, description, is_system)
  VALUES (p_org_id, 'Admin', 'admin', 'Full operational access except ownership transfer', TRUE)
  RETURNING id INTO v_admin_role_id;

  INSERT INTO public.roles (organization_id, name, slug, description, is_system)
  VALUES (p_org_id, 'Manager', 'manager', 'Manage store operations, inventory, purchases, and staff', TRUE)
  RETURNING id INTO v_manager_role_id;

  INSERT INTO public.roles (organization_id, name, slug, description, is_system)
  VALUES (p_org_id, 'Cashier', 'cashier', 'Operate POS billing and view customers and sales', TRUE)
  RETURNING id INTO v_cashier_role_id;

  INSERT INTO public.roles (organization_id, name, slug, description, is_system)
  VALUES (p_org_id, 'Inventory Manager', 'inventory_manager', 'Manage products, stock adjustments, transfers, and purchases', TRUE)
  RETURNING id INTO v_inv_role_id;

  INSERT INTO public.roles (organization_id, name, slug, description, is_system)
  VALUES (p_org_id, 'Accountant', 'accountant', 'View sales, expenses, and financial reports', TRUE)
  RETURNING id INTO v_acc_role_id;

  -- Owner & Admin get all permissions
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_owner_role_id, id FROM public.permissions;

  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_admin_role_id, id FROM public.permissions;

  -- Manager permissions
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_manager_role_id, id FROM public.permissions
  WHERE code IN (
    'view_dashboard', 'create_sales', 'cancel_sales', 'view_sales',
    'manage_products', 'manage_inventory', 'manage_purchases',
    'manage_customers', 'manage_expenses', 'view_reports', 'use_ai_assistant'
  );

  -- Cashier permissions
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_cashier_role_id, id FROM public.permissions
  WHERE code IN ('view_dashboard', 'create_sales', 'view_sales', 'manage_customers');

  -- Inventory Manager permissions
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_inv_role_id, id FROM public.permissions
  WHERE code IN ('view_dashboard', 'manage_products', 'manage_inventory', 'manage_purchases');

  -- Accountant permissions
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_acc_role_id, id FROM public.permissions
  WHERE code IN ('view_dashboard', 'view_sales', 'manage_expenses', 'view_reports', 'use_ai_assistant');

  RETURN v_owner_role_id;
END;
$$;
