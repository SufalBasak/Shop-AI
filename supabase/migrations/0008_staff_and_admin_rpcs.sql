-- Migration 0008: Staff Invitation Auto-Link, Role Permissions RPC, Dashboard Aggregation, & Admin Helpers
-- Execution Order: 8

-- Enhance handle_new_user to auto-link pending staff invitations by email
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

  -- Attach any pending organization invitations matching this email
  UPDATE public.organization_members
  SET user_id = NEW.id,
      status = 'active',
      joined_at = NOW()
  WHERE lower(invited_email) = lower(NEW.email)
    AND user_id IS NULL
    AND is_active = TRUE;

  RETURN NEW;
END;
$$;

-- Invite or attach staff member securely
CREATE OR REPLACE FUNCTION public.invite_staff_member(
  p_org_id UUID,
  p_email TEXT,
  p_full_name TEXT,
  p_role_id UUID,
  p_all_stores BOOLEAN DEFAULT TRUE,
  p_store_ids UUID[] DEFAULT ARRAY[]::UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target_user_id UUID;
  v_member_id UUID;
  v_role RECORD;
  v_sid UUID;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'manage_staff') THEN
    RAISE EXCEPTION 'Permission denied: manage_staff required';
  END IF;

  SELECT * INTO v_role FROM public.roles WHERE id = p_role_id AND organization_id = p_org_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid role for this organization';
  END IF;

  IF v_role.slug = 'owner' THEN
    RAISE EXCEPTION 'Cannot assign owner role via staff invite';
  END IF;

  SELECT id INTO v_target_user_id FROM public.profiles WHERE lower(email) = lower(TRIM(p_email)) LIMIT 1;

  INSERT INTO public.organization_members (
    organization_id, user_id, invited_email, full_name, role_id,
    is_active, all_stores, status, invited_by, joined_at
  ) VALUES (
    p_org_id,
    v_target_user_id,
    lower(TRIM(p_email)),
    NULLIF(TRIM(p_full_name), ''),
    p_role_id,
    TRUE,
    p_all_stores,
    CASE WHEN v_target_user_id IS NOT NULL THEN 'active' ELSE 'invited' END,
    v_uid,
    CASE WHEN v_target_user_id IS NOT NULL THEN NOW() ELSE NULL END
  )
  RETURNING id INTO v_member_id;

  IF NOT p_all_stores AND array_length(p_store_ids, 1) > 0 THEN
    FOREACH v_sid IN ARRAY p_store_ids LOOP
      INSERT INTO public.organization_member_stores (member_id, store_id)
      VALUES (v_member_id, v_sid)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_data)
  VALUES (
    p_org_id, v_uid, 'staff.invited', 'organization_member', v_member_id,
    jsonb_build_object('email', lower(TRIM(p_email)), 'role', v_role.name)
  );

  RETURN jsonb_build_object(
    'member_id', v_member_id,
    'status', CASE WHEN v_target_user_id IS NOT NULL THEN 'active' ELSE 'invited' END
  );
END;
$$;

-- Super Admin: list businesses with subscription & store counts
CREATE OR REPLACE FUNCTION public.admin_list_businesses()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Super admin access required';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(b))
    FROM (
      SELECT
        o.id, o.name, o.business_email, o.category, o.city, o.state, o.country,
        o.is_active, o.created_at,
        p.full_name AS owner_name, p.email AS owner_email,
        sp.name AS plan_name, sp.code AS plan_code, s.status AS subscription_status,
        (SELECT COUNT(*) FROM public.stores st WHERE st.organization_id = o.id) AS stores_count,
        (SELECT COUNT(*) FROM public.organization_members om WHERE om.organization_id = o.id AND om.is_active = TRUE) AS staff_count
      FROM public.organizations o
      LEFT JOIN public.profiles p ON p.id = o.owner_id
      LEFT JOIN public.subscriptions s ON s.organization_id = o.id
      LEFT JOIN public.subscription_plans sp ON sp.id = s.plan_id
      ORDER BY o.created_at DESC
    ) b
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_business_status(p_org_id UUID, p_is_active BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Super admin access required';
  END IF;
  UPDATE public.organizations SET is_active = p_is_active WHERE id = p_org_id;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_data)
  VALUES (p_org_id, auth.uid(), 'admin.org_status_changed', 'organization', p_org_id, jsonb_build_object('is_active', p_is_active));
END;
$$;
