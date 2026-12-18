-- Development Seed Data Helper (NOT executed automatically in production)
-- Run manually in Supabase SQL Editor for local/staging demos AFTER creating a business via onboarding.
-- Replace :ORG_ID and :STORE_ID with your test organization and store UUIDs.

/*
DO $$
DECLARE
  v_org_id UUID := '00000000-0000-0000-0000-000000000000';
  v_store_id UUID := '00000000-0000-0000-0000-000000000000';
  v_cat_bev UUID;
  v_cat_groc UUID;
  v_prod_id UUID;
BEGIN
  INSERT INTO public.categories (organization_id, name, slug, description)
  VALUES
    (v_org_id, 'Beverages', 'beverages', 'Tea, coffee, juices, and soft drinks')
  RETURNING id INTO v_cat_bev;

  INSERT INTO public.categories (organization_id, name, slug, description)
  VALUES
    (v_org_id, 'Staples & Grains', 'staples-grains', 'Rice, wheat flour, pulses, and cooking oils')
  RETURNING id INTO v_cat_groc;

  INSERT INTO public.products (
    organization_id, store_id, category_id, name, sku, barcode, brand,
    purchase_price, selling_price, tax_percentage, unit, min_stock
  ) VALUES (
    v_org_id, v_store_id, v_cat_bev, 'Premium Assam Tea 500g', 'TEA-500', '8901234567891', 'Tata Tea',
    185.00, 240.00, 5.00, 'pack', 10
  ) RETURNING id INTO v_prod_id;

  INSERT INTO public.inventory (organization_id, store_id, product_id, quantity)
  VALUES (v_org_id, v_store_id, v_prod_id, 45);
END $$;
*/
