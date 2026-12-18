-- Migration 0009: Fix unassigned PL/pgSQL RECORD access (v_variant / v_inv) in create_pos_sale
-- Execution Order: 9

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

  INSERT INTO public.sales (
    organization_id, store_id, customer_id, cashier_id, invoice_number,
    status, payment_method, notes, idempotency_key
  ) VALUES (
    p_org_id, p_store_id, p_customer_id, v_uid, v_invoice_number,
    'paid', p_payment_method, p_notes, p_idempotency_key
  )
  RETURNING id INTO v_sale_id;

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
