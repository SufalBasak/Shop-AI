import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Package } from 'lucide-react';
import { Badge, Button, Card, CardHeader, ErrorState, Skeleton } from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function ProductDetailsPage() {
  const { id } = useParams();
  const { organization, currency } = useBusiness();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['product-detail', id],
    enabled: Boolean(id && organization?.id),
    queryFn: async () => {
      const [prodRes, invRes, salesRes] = await Promise.all([
        supabase
          .from('products')
          .select('*, category:categories(name), variants:product_variants(*)')
          .eq('id', id)
          .eq('organization_id', organization.id)
          .single(),
        supabase
          .from('inventory')
          .select('*, store:stores(name, code)')
          .eq('product_id', id)
          .eq('organization_id', organization.id),
        supabase
          .from('sale_items')
          .select('id, quantity, unit_price, line_total, created_at, sale:sales(invoice_number, status)')
          .eq('product_id', id)
          .eq('organization_id', organization.id)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      if (prodRes.error) throw prodRes.error;
      return {
        product: prodRes.data,
        inventory: invRes.data || [],
        salesHistory: salesRes.data || [],
      };
    },
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (error) return <ErrorState title="Product not found" message={error.message} onRetry={refetch} />;

  const { product, inventory, salesHistory } = data;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/app/products">
          <Button variant="secondary" size="sm" icon={ArrowLeft}>
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">{product.name}</h1>
          <p className="text-xs text-[#64748B]">
            SKU: {product.sku} {product.barcode ? `• Barcode: ${product.barcode}` : ''}
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2">
          <CardHeader title="Product Information" />
          <div className="flex flex-col sm:flex-row gap-5">
            {product.image_url ? (
              <img
                src={product.image_url}
                alt={product.name}
                className="h-32 w-32 rounded-[10px] object-cover border border-[#E2E8F0]"
              />
            ) : (
              <div className="h-32 w-32 rounded-[10px] bg-[#F1F5F9] text-[#64748B] flex items-center justify-center shrink-0">
                <Package className="h-8 w-8" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm flex-1">
              <div>
                <p className="text-xs text-[#64748B]">Category</p>
                <p className="font-medium text-[#0F172A]">{product.category?.name || 'Uncategorized'}</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Brand</p>
                <p className="font-medium text-[#0F172A]">{product.brand || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Purchase Cost</p>
                <p className="font-medium text-[#0F172A]">{formatCurrency(product.purchase_price, currency)}</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Selling Price</p>
                <p className="font-semibold text-[#2563EB]">{formatCurrency(product.selling_price, currency)}</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Tax Rate</p>
                <p className="font-medium text-[#0F172A]">{product.tax_percentage}%</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Minimum Stock</p>
                <p className="font-medium text-[#0F172A]">
                  {product.min_stock} {product.unit}
                </p>
              </div>
            </div>
          </div>
          {product.description && (
            <p className="mt-4 pt-4 border-t border-[#E2E8F0] text-sm text-[#475569]">{product.description}</p>
          )}
        </Card>

        <Card>
          <CardHeader title="Stock by Store" />
          {inventory.length === 0 ? (
            <p className="text-xs text-[#64748B]">No stock recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {inventory.map((inv) => (
                <div key={inv.id} className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between">
                  <span className="text-sm font-medium text-[#0F172A]">
                    {inv.store?.name} ({inv.store?.code})
                  </span>
                  <Badge tone={Number(inv.quantity) <= product.min_stock ? 'warning' : 'success'}>
                    {inv.quantity} {product.unit}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Sales History" subtitle="Recent customer invoices containing this product" />
        {salesHistory.length === 0 ? (
          <p className="text-xs text-[#64748B]">No sales recorded for this product yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs text-[#64748B]">
                  <th className="py-2">Invoice #</th>
                  <th className="py-2">Date</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Unit Price</th>
                  <th className="py-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {salesHistory.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 font-medium">{item.sale?.invoice_number}</td>
                    <td className="py-2.5 text-[#64748B]">{formatDateTime(item.created_at)}</td>
                    <td className="py-2.5 text-right">{item.quantity}</td>
                    <td className="py-2.5 text-right">{formatCurrency(item.unit_price, currency)}</td>
                    <td className="py-2.5 text-right font-semibold">{formatCurrency(item.line_total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
