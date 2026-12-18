-- Migration 0006: Transactional Business RPCs & Super Admin RPCs
-- Execution Order: 6

-- 1. BUSINESS ONBOARDING RPC
CREATE OR REPLACE FUNCTION public.onboard_business(
  p_business_name TEXT,
  p_owner_name TEXT,
  p_business_email TEXT,
  p_phone TEXT,
  p_category TEXT,
  p_country TEXT DEFAULT 'India',
  p_state TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_currency TEXT DEFAULT 'INR',
  p_logo_url TEXT DEFAULT NULL,
  p_store_name TEXT DEFAULT 'Main Store'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_org_id UUID;
  v_store_id UUID;
  v_member_id UUID;
  v_owner_role_id UUID;
  v_free_plan_id UUID;
  v_slug TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Update profile name & phone
  UPDATE public.profiles
  SET full_name = COALESCE(NULLIF(TRIM(p_owner_name), ''), full_name),
      phone = COALESCE(NULLIF(TRIM(p_phone), ''), phone)
  WHERE id = v_uid;

  v_slug := regexp_replace(lower(TRIM(p_business_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug) || '-' || substr(gen_random_uuid()::text, 1, 6);

  INSERT INTO public.organizations (
    owner_id, name, slug, business_email, phone, category,
    country, state, city, address, gstin, currency, logo_url
  ) VALUES (
    v_uid, TRIM(p_business_name), v_slug, TRIM(p_business_email), p_phone, p_category,
    COALESCE(NULLIF(TRIM(p_country), ''), 'India'), p_state, p_city, p_address, p_gstin,
    COALESCE(NULLIF(TRIM(p_currency), ''), 'INR'), p_logo_url
  )
  RETURNING id INTO v_org_id;

  -- Seed default roles for this org
  v_owner_role_id := public.seed_organization_roles(v_org_id);

  -- Create default store
  INSERT INTO public.stores (
    organization_id, name, code, phone, email, address, city, state, country, gstin, is_default
  ) VALUES (
    v_org_id, COALESCE(NULLIF(TRIM(p_store_name), ''), 'Main Store'), 'MAIN',
    p_phone, p_business_email, p_address, p_city, p_state,
    COALESCE(NULLIF(TRIM(p_country), ''), 'India'), p_gstin, TRUE
  )
  RETURNING id INTO v_store_id;

  -- Assign user as owner
  INSERT INTO public.organization_members (
    organization_id, user_id, invited_email, full_name, role_id, is_active, all_stores, status, joined_at
  ) VALUES (
    v_org_id, v_uid, p_business_email, p_owner_name, v_owner_role_id, TRUE, TRUE, 'active', NOW()
  )
  RETURNING id INTO v_member_id;

  -- Attach Free subscription plan
  SELECT id INTO v_free_plan_id FROM public.subscription_plans WHERE code = 'free' LIMIT 1;
  IF v_free_plan_id IS NOT NULL THEN
    INSERT INTO public.subscriptions (organization_id, plan_id, status, billing_cycle)
    VALUES (v_org_id, v_free_plan_id, 'active', 'monthly');
  END IF;

  -- Default notification preferences
  INSERT INTO public.notification_preferences (organization_id, user_id)
  VALUES (v_org_id, v_uid)
  ON CONFLICT DO NOTHING;

  -- Audit log
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_data)
  VALUES (
    v_org_id, v_uid, 'organization.created', 'organization', v_org_id,
    jsonb_build_object('name', p_business_name, 'category', p_category, 'store_id', v_store_id)
  );

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'store_id', v_store_id,
    'member_id', v_member_id
  );
END;
$$;

-- 2. ADJUST INVENTORY RPC (Immutable ledger enforced)
CREATE OR REPLACE FUNCTION public.adjust_inventory(
  p_org_id UUID,
  p_store_id UUID,
  p_product_id UUID,
  p_variant_id UUID DEFAULT NULL,
  p_quantity_change NUMERIC DEFAULT 0,
  p_movement_type TEXT DEFAULT 'adjustment',
  p_notes TEXT DEFAULT NULL,
  p_reference_type TEXT DEFAULT 'manual',
  p_reference_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv_id UUID;
  v_prev_qty NUMERIC(14, 3) := 0;
  v_new_qty NUMERIC(14, 3);
  v_product RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_org_permission(p_org_id, 'manage_inventory')
     AND NOT public.has_org_permission(p_org_id, 'manage_products') THEN
    RAISE EXCEPTION 'Permission denied: manage_inventory required';
  END IF;

  IF NOT public.has_store_access(p_org_id, p_store_id) THEN
    RAISE EXCEPTION 'Permission denied for this store';
  END IF;

  IF p_movement_type NOT IN ('purchase', 'sale', 'return', 'adjustment', 'transfer', 'damage') THEN
    RAISE EXCEPTION 'Invalid movement type: %', p_movement_type;
  END IF;

  SELECT id, name, min_stock INTO v_product
  FROM public.products
  WHERE id = p_product_id AND organization_id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found in organization';
  END IF;

  SELECT id, quantity INTO v_inv_id, v_prev_qty
  FROM public.inventory
  WHERE store_id = p_store_id
    AND product_id = p_product_id
    AND COALESCE(variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = COALESCE(p_variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
  FOR UPDATE;

  IF NOT FOUND THEN
    v_prev_qty := 0;
    v_new_qty := v_prev_qty + p_quantity_change;
    IF v_new_qty < 0 THEN
      RAISE EXCEPTION 'Stock cannot be negative for %', v_product.name;
    END IF;
    INSERT INTO public.inventory (organization_id, store_id, product_id, variant_id, quantity)
    VALUES (p_org_id, p_store_id, p_product_id, p_variant_id, v_new_qty)
    RETURNING id INTO v_inv_id;
  ELSE
    v_new_qty := v_prev_qty + p_quantity_change;
    IF v_new_qty < 0 THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, change: %)', v_product.name, v_prev_qty, p_quantity_change;
    END IF;
    UPDATE public.inventory SET quantity = v_new_qty WHERE id = v_inv_id;
  END IF;

  INSERT INTO public.inventory_movements (
    organization_id, store_id, product_id, variant_id,
    movement_type, quantity_change, previous_quantity, new_quantity,
    reference_type, reference_id, notes, performed_by
  ) VALUES (
    p_org_id, p_store_id, p_product_id, p_variant_id,
    p_movement_type, p_quantity_change, v_prev_qty, v_new_qty,
    p_reference_type, p_reference_id, p_notes, v_uid
  );

  -- Low/Out of stock notification
  IF v_new_qty = 0 THEN
    INSERT INTO public.notifications (organization_id, store_id, type, title, message, severity, metadata)
    VALUES (
      p_org_id, p_store_id, 'out_of_stock',
      'Out of Stock Alert',
      v_product.name || ' is now out of stock.',
      'danger',
      jsonb_build_object('product_id', p_product_id, 'quantity', v_new_qty)
    );
  ELSIF v_new_qty <= v_product.min_stock AND p_quantity_change < 0 THEN
    INSERT INTO public.notifications (organization_id, store_id, type, title, message, severity, metadata)
    VALUES (
      p_org_id, p_store_id, 'low_stock',
      'Low Stock Alert',
      v_product.name || ' has fallen to ' || v_new_qty || ' units (min: ' || v_product.min_stock || ').',
      'warning',
      jsonb_build_object('product_id', p_product_id, 'quantity', v_new_qty)
    );
  END IF;

  RETURN jsonb_build_object(
    'inventory_id', v_inv_id,
    'previous_quantity', v_prev_qty,
    'new_quantity', v_new_qty
  );
END;
$$;

-- 3. TRANSFER INVENTORY BETWEEN STORES
CREATE OR REPLACE FUNCTION public.transfer_inventory(
  p_org_id UUID,
  p_from_store_id UUID,
  p_to_store_id UUID,
  p_product_id UUID,
  p_variant_id UUID DEFAULT NULL,
  p_quantity NUMERIC DEFAULT 0,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_transfer_id UUID := gen_random_uuid();
  v_from_res JSONB;
  v_to_res JSONB;
BEGIN
  IF p_from_store_id = p_to_store_id THEN
    RAISE EXCEPTION 'Source and destination stores must be different';
  END IF;

  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'Transfer quantity must be greater than zero';
  END IF;

  IF NOT public.has_org_permission(p_org_id, 'manage_inventory') THEN
    RAISE EXCEPTION 'Permission denied: manage_inventory required';
  END IF;

  IF NOT public.has_store_access(p_org_id, p_from_store_id)
     OR NOT public.has_store_access(p_org_id, p_to_store_id) THEN
    RAISE EXCEPTION 'Permission denied for selected stores';
  END IF;

  v_from_res := public.adjust_inventory(
    p_org_id, p_from_store_id, p_product_id, p_variant_id,
    -p_quantity, 'transfer', COALESCE(p_notes, 'Stock transfer out'), 'transfer', v_transfer_id
  );

  v_to_res := public.adjust_inventory(
    p_org_id, p_to_store_id, p_product_id, p_variant_id,
    p_quantity, 'transfer', COALESCE(p_notes, 'Stock transfer in'), 'transfer', v_transfer_id
  );

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_data)
  VALUES (
    p_org_id, v_uid, 'inventory.transferred', 'inventory_transfer', v_transfer_id,
    jsonb_build_object(
      'from_store_id', p_from_store_id, 'to_store_id', p_to_store_id,
      'product_id', p_product_id, 'quantity', p_quantity
    )
  );

  RETURN jsonb_build_object(
    'transfer_id', v_transfer_id,
    'source', v_from_res,
    'destination', v_to_res
  );
END;
$$;

-- 4. RECEIVE PURCHASE ORDER ATOMICALLY
CREATE OR REPLACE FUNCTION public.receive_purchase(
  p_org_id UUID,
  p_purchase_id UUID,
  p_paid_amount NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_purchase RECORD;
  v_item RECORD;
  v_new_paid NUMERIC(14, 2);
  v_pay_status TEXT;
  v_due NUMERIC(14, 2);
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'manage_purchases') THEN
    RAISE EXCEPTION 'Permission denied: manage_purchases required';
  END IF;

  SELECT * INTO v_purchase
  FROM public.purchases
  WHERE id = p_purchase_id AND organization_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase order not found';
  END IF;

  IF NOT public.has_store_access(p_org_id, v_purchase.store_id) THEN
    RAISE EXCEPTION 'Permission denied for this store';
  END IF;

  IF v_purchase.status IN ('received', 'cancelled') THEN
    RAISE EXCEPTION 'Purchase order is already %', v_purchase.status;
  END IF;

  FOR v_item IN
    SELECT * FROM public.purchase_items WHERE purchase_id = p_purchase_id
  LOOP
    IF v_item.quantity - v_item.received_quantity > 0 THEN
      PERFORM public.adjust_inventory(
        p_org_id,
        v_purchase.store_id,
        v_item.product_id,
        v_item.variant_id,
        (v_item.quantity - v_item.received_quantity),
        'purchase',
        'Received PO ' || v_purchase.purchase_number,
        'purchase',
        p_purchase_id
      );

      UPDATE public.purchase_items
      SET received_quantity = quantity
      WHERE id = v_item.id;
    END IF;
  END LOOP;

  v_new_paid := COALESCE(p_paid_amount, v_purchase.paid_amount);
  v_new_paid := LEAST(v_new_paid, v_purchase.total_amount);
  v_due := GREATEST(0, v_purchase.total_amount - v_new_paid);

  IF v_new_paid >= v_purchase.total_amount THEN
    v_pay_status := 'paid';
  ELSIF v_new_paid > 0 THEN
    v_pay_status := 'partially_paid';
  ELSE
    v_pay_status := 'unpaid';
  END IF;

  UPDATE public.purchases
  SET status = 'received',
      received_at = NOW(),
      paid_amount = v_new_paid,
      payment_status = v_pay_status
  WHERE id = p_purchase_id;

  IF v_due > 0 THEN
    UPDATE public.suppliers
    SET outstanding_balance = outstanding_balance + v_due
    WHERE id = v_purchase.supplier_id;
  END IF;

  INSERT INTO public.notifications (organization_id, store_id, type, title, message, severity, metadata)
  VALUES (
    p_org_id, v_purchase.store_id, 'purchase_received',
    'Purchase Received',
    'Purchase order ' || v_purchase.purchase_number || ' has been received into stock.',
    'success',
    jsonb_build_object('purchase_id', p_purchase_id, 'purchase_number', v_purchase.purchase_number)
  );

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_data)
  VALUES (
    p_org_id, v_uid, 'purchase.received', 'purchase', p_purchase_id,
    jsonb_build_object('purchase_number', v_purchase.purchase_number, 'total_amount', v_purchase.total_amount)
  );

  RETURN jsonb_build_object(
    'purchase_id', p_purchase_id,
    'status', 'received',
    'payment_status', v_pay_status
  );
END;
$$;

-- 5. ATOMIC POS CHECKOUT RPC
CREATE OR REPLACE FUNCTION public.create_pos_sale(
  p_org_id UUID,
  p_store_id UUID,
  p_customer_id UUID DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'Cash',
  p_paid_amount NUMERIC DEFAULT 0,
  p_discount_amount NUMERIC DEFAULT 0,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key UUID DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_sale RECORD;
  v_store RECORD;
  v_customer RECORD;
  v_inv_seq INTEGER;
  v_invoice_number TEXT;
  v_sale_id UUID;
  v_invoice_id UUID;
  v_item JSONB;
  v_product RECORD;
  v_variant RECORD;
  v_inv RECORD;
  v_variant_id UUID;
  v_item_name TEXT;
  v_item_sku TEXT;
  v_avail_qty NUMERIC(14, 3);
  v_qty NUMERIC(14, 3);
  v_unit_price NUMERIC(14, 2);
  v_cost_price NUMERIC(14, 2);
  v_item_disc NUMERIC(14, 2);
  v_tax_pct NUMERIC(5, 2);
  v_line_base NUMERIC(14, 2);
  v_line_tax NUMERIC(14, 2);
  v_line_total NUMERIC(14, 2);
  v_subtotal NUMERIC(14, 2) := 0;
  v_total_tax NUMERIC(14, 2) := 0;
  v_total_item_disc NUMERIC(14, 2) := 0;
  v_grand_total NUMERIC(14, 2);
  v_paid NUMERIC(14, 2);
  v_due NUMERIC(14, 2);
  v_sale_status TEXT;
  v_new_qty NUMERIC(14, 3);
  v_cust_snapshot JSONB := '{}'::jsonb;
  v_store_snapshot JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_org_permission(p_org_id, 'create_sales') THEN
    RAISE EXCEPTION 'Permission denied: create_sales required';
  END IF;

  IF NOT public.has_store_access(p_org_id, p_store_id) THEN
    RAISE EXCEPTION 'Permission denied for this store';
  END IF;

  IF jsonb_array_length(COALESCE(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Cart cannot be empty';
  END IF;

  -- Idempotency check to prevent duplicate submissions
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id, invoice_number, grand_total, status INTO v_existing_sale
    FROM public.sales
    WHERE organization_id = p_org_id AND idempotency_key = p_idempotency_key;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'sale_id', v_existing_sale.id,
        'invoice_number', v_existing_sale.invoice_number,
        'grand_total', v_existing_sale.grand_total,
        'status', v_existing_sale.status,
        'duplicate', TRUE
      );
    END IF;
  END IF;

  -- Lock store row for sequential invoice number
  SELECT * INTO v_store
  FROM public.stores
  WHERE id = p_store_id AND organization_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  v_inv_seq := v_store.invoice_sequence + 1;
  UPDATE public.stores SET invoice_sequence = v_inv_seq WHERE id = p_store_id;

  v_invoice_number := v_store.invoice_prefix || '-' || to_char(NOW(), 'YYYYMM') || '-' || lpad(v_inv_seq::text, 4, '0');

  v_store_snapshot := jsonb_build_object(
    'name', v_store.name,
    'code', v_store.code,
    'phone', v_store.phone,
    'email', v_store.email,
    'address', v_store.address,
    'city', v_store.city,
    'state', v_store.state,
    'gstin', v_store.gstin
  );

  IF p_customer_id IS NOT NULL THEN
    SELECT * INTO v_customer
    FROM public.customers
    WHERE id = p_customer_id AND organization_id = p_org_id;

    IF FOUND THEN
      v_cust_snapshot := jsonb_build_object(
        'id', v_customer.id,
        'full_name', v_customer.full_name,
        'phone', v_customer.phone,
        'email', v_customer.email,
        'address', v_customer.address,
        'gstin', v_customer.gstin
      );
    END IF;
  END IF;

  -- Create draft sale header first (totals updated after line validation)
  INSERT INTO public.sales (
    organization_id, store_id, customer_id, cashier_id, invoice_number,
    status, payment_method, notes, idempotency_key
  ) VALUES (
    p_org_id, p_store_id, p_customer_id, v_uid, v_invoice_number,
    'paid', p_payment_method, p_notes, p_idempotency_key
  )
  RETURNING id INTO v_sale_id;

  -- Process each cart item atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::numeric;
    v_item_disc := GREATEST(0, COALESCE((v_item->>'discount_amount')::numeric, 0));

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than 0';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::uuid
      AND organization_id = p_org_id
      AND is_active = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found or inactive';
    END IF;

    v_unit_price := v_product.selling_price;
    v_cost_price := v_product.purchase_price;
    v_tax_pct := v_product.tax_percentage;
    v_variant_id := NULLIF(v_item->>'variant_id', '')::uuid;
    v_item_name := v_product.name;
    v_item_sku := v_product.sku;

    IF v_variant_id IS NOT NULL THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = v_variant_id
        AND product_id = v_product.id
        AND organization_id = p_org_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Product variant not found';
      END IF;
      v_unit_price := v_variant.selling_price;
      v_cost_price := v_variant.purchase_price;
      v_item_name := v_product.name || ' (' || v_variant.name || ')';
      v_item_sku := COALESCE(v_variant.sku, v_product.sku);
    END IF;

    -- Lock inventory row
    SELECT * INTO v_inv
    FROM public.inventory
    WHERE store_id = p_store_id
      AND product_id = v_product.id
      AND COALESCE(variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
          = COALESCE(v_variant_id, '00000000-0000-0000-0000-000000000000'::uuid)
    FOR UPDATE;

    IF NOT FOUND THEN
      v_avail_qty := 0;
    ELSE
      v_avail_qty := v_inv.quantity;
    END IF;

    IF v_avail_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for "%" (available: %, requested: %)',
        v_item_name, v_avail_qty, v_qty;
    END IF;

    v_new_qty := v_avail_qty - v_qty;
    UPDATE public.inventory SET quantity = v_new_qty WHERE id = v_inv.id;

    INSERT INTO public.inventory_movements (
      organization_id, store_id, product_id, variant_id,
      movement_type, quantity_change, previous_quantity, new_quantity,
      reference_type, reference_id, notes, performed_by
    ) VALUES (
      p_org_id, p_store_id, v_product.id, v_variant_id,
      'sale', -v_qty, v_avail_qty, v_new_qty,
      'sale', v_sale_id, 'POS Sale ' || v_invoice_number, v_uid
    );

    -- Alerts for low / out of stock
    IF v_new_qty = 0 THEN
      INSERT INTO public.notifications (organization_id, store_id, type, title, message, severity, metadata)
      VALUES (
        p_org_id, p_store_id, 'out_of_stock', 'Out of Stock Alert',
        v_item_name || ' is now out of stock after invoice ' || v_invoice_number,
        'danger', jsonb_build_object('product_id', v_product.id, 'quantity', 0)
      );
    ELSIF v_new_qty <= v_product.min_stock THEN
      INSERT INTO public.notifications (organization_id, store_id, type, title, message, severity, metadata)
      VALUES (
        p_org_id, p_store_id, 'low_stock', 'Low Stock Alert',
        v_item_name || ' is low on stock (' || v_new_qty || ' remaining)',
        'warning', jsonb_build_object('product_id', v_product.id, 'quantity', v_new_qty)
      );
    END IF;

    v_line_base := GREATEST(0, (v_unit_price * v_qty) - v_item_disc);
    v_line_tax := ROUND(v_line_base * (v_tax_pct / 100.0), 2);
    v_line_total := v_line_base + v_line_tax;

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
    v_total_item_disc := v_total_item_disc + v_item_disc;
    v_total_tax := v_total_tax + v_line_tax;

    INSERT INTO public.sale_items (
      organization_id, sale_id, product_id, variant_id,
      product_name, sku, quantity, unit_price, cost_price,
      discount_amount, tax_percentage, tax_amount, line_total
    ) VALUES (
      p_org_id, v_sale_id, v_product.id, v_variant_id,
      v_item_name,
      v_item_sku,
      v_qty, v_unit_price, v_cost_price,
      v_item_disc, v_tax_pct, v_line_tax, v_line_total
    );
  END LOOP;

  v_grand_total := GREATEST(0, v_subtotal - v_total_item_disc - GREATEST(0, COALESCE(p_discount_amount, 0)) + v_total_tax);
  v_paid := LEAST(GREATEST(0, COALESCE(p_paid_amount, v_grand_total)), v_grand_total);
  v_due := GREATEST(0, v_grand_total - v_paid);

  IF v_due = 0 THEN
    v_sale_status := 'paid';
  ELSIF v_paid > 0 THEN
    v_sale_status := 'partially_paid';
  ELSE
    v_sale_status := 'unpaid';
  END IF;

  UPDATE public.sales
  SET subtotal = v_subtotal,
      discount_amount = v_total_item_disc + GREATEST(0, COALESCE(p_discount_amount, 0)),
      tax_amount = v_total_tax,
      grand_total = v_grand_total,
      paid_amount = v_paid,
      due_amount = v_due,
      status = v_sale_status
  WHERE id = v_sale_id;

  INSERT INTO public.invoices (
    organization_id, store_id, sale_id, invoice_number,
    store_snapshot, customer_snapshot,
    subtotal, discount_amount, tax_amount, grand_total, status
  ) VALUES (
    p_org_id, p_store_id, v_sale_id, v_invoice_number,
    v_store_snapshot, v_cust_snapshot,
    v_subtotal, v_total_item_disc + GREATEST(0, COALESCE(p_discount_amount, 0)),
    v_total_tax, v_grand_total, v_sale_status
  )
  RETURNING id INTO v_invoice_id;

  IF v_paid > 0 THEN
    INSERT INTO public.payments (
      organization_id, store_id, sale_id, customer_id,
      amount, payment_method, status, recorded_by
    ) VALUES (
      p_org_id, p_store_id, v_sale_id, p_customer_id,
      v_paid, p_payment_method, 'completed', v_uid
    );
  END IF;

  IF p_customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET total_spent = total_spent + v_grand_total,
        orders_count = orders_count + 1,
        outstanding_balance = outstanding_balance + v_due
    WHERE id = p_customer_id AND organization_id = p_org_id;
  END IF;

  INSERT INTO public.notifications (organization_id, store_id, type, title, message, severity, metadata)
  VALUES (
    p_org_id, p_store_id, 'new_sale', 'New Sale Recorded',
    'Invoice ' || v_invoice_number || ' completed for ' || v_grand_total,
    'info', jsonb_build_object('sale_id', v_sale_id, 'invoice_number', v_invoice_number, 'grand_total', v_grand_total)
  );

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_data)
  VALUES (
    p_org_id, v_uid, 'sale.created', 'sale', v_sale_id,
    jsonb_build_object('invoice_number', v_invoice_number, 'grand_total', v_grand_total, 'status', v_sale_status)
  );

  RETURN jsonb_build_object(
    'sale_id', v_sale_id,
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'grand_total', v_grand_total,
    'status', v_sale_status
  );
END;
$$;

-- 6. PROCESS SALE CANCELLATION / REFUND WITH STOCK REVERSAL
CREATE OR REPLACE FUNCTION public.process_sale_refund(
  p_org_id UUID,
  p_sale_id UUID,
  p_reason TEXT,
  p_restock BOOLEAN DEFAULT TRUE,
  p_refund_amount NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sale RECORD;
  v_item RECORD;
  v_refund_id UUID;
  v_refund_num TEXT;
  v_amount NUMERIC(14, 2);
  v_new_status TEXT;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'cancel_sales') THEN
    RAISE EXCEPTION 'Permission denied: cancel_sales required';
  END IF;

  SELECT * INTO v_sale
  FROM public.sales
  WHERE id = p_sale_id AND organization_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found';
  END IF;

  IF NOT public.has_store_access(p_org_id, v_sale.store_id) THEN
    RAISE EXCEPTION 'Permission denied for this store';
  END IF;

  IF v_sale.status IN ('cancelled', 'refunded') THEN
    RAISE EXCEPTION 'Sale is already %', v_sale.status;
  END IF;

  v_amount := COALESCE(p_refund_amount, v_sale.paid_amount);
  IF v_amount > v_sale.paid_amount THEN
    RAISE EXCEPTION 'Refund amount cannot exceed paid amount';
  END IF;

  v_refund_num := 'REF-' || to_char(NOW(), 'YYYYMMDD') || '-' || substr(gen_random_uuid()::text, 1, 5);
  v_new_status := CASE WHEN v_amount > 0 THEN 'refunded' ELSE 'cancelled' END;

  INSERT INTO public.refunds (
    organization_id, store_id, sale_id, refund_number, amount, reason, restock_items, processed_by
  ) VALUES (
    p_org_id, v_sale.store_id, p_sale_id, v_refund_num, v_amount, p_reason, p_restock, v_uid
  )
  RETURNING id INTO v_refund_id;

  IF p_restock THEN
    FOR v_item IN SELECT * FROM public.sale_items WHERE sale_id = p_sale_id
    LOOP
      PERFORM public.adjust_inventory(
        p_org_id, v_sale.store_id, v_item.product_id, v_item.variant_id,
        v_item.quantity, 'return', 'Restock from ' || v_refund_num, 'refund', v_refund_id
      );
    END LOOP;
  END IF;

  UPDATE public.sales SET status = v_new_status WHERE id = p_sale_id;
  UPDATE public.invoices SET status = v_new_status WHERE sale_id = p_sale_id;

  IF v_sale.customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET total_spent = GREATEST(0, total_spent - v_sale.grand_total),
        outstanding_balance = GREATEST(0, outstanding_balance - v_sale.due_amount)
    WHERE id = v_sale.customer_id;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_data)
  VALUES (
    p_org_id, v_uid, 'sale.' || v_new_status, 'sale', p_sale_id,
    jsonb_build_object('refund_number', v_refund_num, 'amount', v_amount, 'restock', p_restock, 'reason', p_reason)
  );

  RETURN jsonb_build_object(
    'refund_id', v_refund_id,
    'refund_number', v_refund_num,
    'status', v_new_status
  );
END;
$$;

-- 7. SUPER ADMIN PLATFORM OVERVIEW & MANAGEMENT RPCs
CREATE OR REPLACE FUNCTION public.admin_get_platform_overview()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_orgs INTEGER;
  v_total_users INTEGER;
  v_total_stores INTEGER;
  v_total_revenue NUMERIC(14, 2);
  v_sub_stats JSONB;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Super admin access required';
  END IF;

  SELECT COUNT(*) INTO v_total_orgs FROM public.organizations;
  SELECT COUNT(*) INTO v_total_users FROM public.profiles;
  SELECT COUNT(*) INTO v_total_stores FROM public.stores;
  SELECT COALESCE(SUM(amount_inr), 0) INTO v_total_revenue
  FROM public.subscription_payments WHERE status = 'verified';

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_sub_stats
  FROM (
    SELECT sp.name AS plan_name, sp.code AS plan_code, COUNT(s.id) AS count
    FROM public.subscription_plans sp
    LEFT JOIN public.subscriptions s ON s.plan_id = sp.id AND s.status = 'active'
    GROUP BY sp.id, sp.name, sp.code, sp.sort_order
    ORDER BY sp.sort_order
  ) t;

  RETURN jsonb_build_object(
    'total_businesses', v_total_orgs,
    'total_users', v_total_users,
    'total_stores', v_total_stores,
    'subscription_revenue_inr', v_total_revenue,
    'plan_distribution', v_sub_stats
  );
END;
$$;
