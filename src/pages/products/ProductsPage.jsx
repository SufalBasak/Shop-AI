import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { BulkCsvImportModal } from '../../components/products/BulkCsvImportModal';
import {
  Archive,
  Download,
  Edit3,
  Eye,
  FolderPlus,
  Package,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  ErrorState,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { productSchema } from '../../schemas/entitySchemas';
import { uploadFileToBucket } from '../../services/storageService';
import { exportToCsv } from '../../utils/exportCsv';
import { formatCurrency, slugify } from '../../utils/formatters';

export default function ProductsPage() {
  const { organization, currentStore, currency } = useBusiness();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [variants, setVariants] = useState([]);
  const [newCategoryName, setNewCategoryName] = useState('');

  const { data: categories = [] } = useQuery({
    queryKey: ['categories', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('organization_id', organization.id)
        .order('name');
      if (error) throw error;
      return data || [];
    },
  });

  const { data: products = [], isLoading, error, refetch } = useQuery({
    queryKey: ['products', organization?.id, currentStore?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data, error: prodErr } = await supabase
        .from('products')
        .select(`
          *,
          category:categories(id, name),
          variants:product_variants(*),
          inventory:inventory(store_id, variant_id, quantity)
        `)
        .eq('organization_id', organization.id)
        .order('created_at', { ascending: false });
      if (prodErr) throw prodErr;
      return data || [];
    },
  });

  const enrichedProducts = useMemo(() => {
    const q = (searchParams.get('q') || '').toLowerCase();
    return products
      .map((p) => {
        const storeStock = (p.inventory || [])
          .filter((inv) => !currentStore || inv.store_id === currentStore.id)
          .reduce((sum, inv) => sum + Number(inv.quantity || 0), 0);
        return { ...p, current_stock: storeStock };
      })
      .filter((p) => {
        if (statusFilter === 'active' && !p.is_active) return false;
        if (statusFilter === 'archived' && p.is_active) return false;
        if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;
        if (q && !`${p.name} ${p.sku} ${p.barcode || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [products, currentStore, statusFilter, categoryFilter, searchParams]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(productSchema) });

  const openCreateModal = () => {
    setEditingProduct(null);
    setImageFile(null);
    setVariants([]);
    reset({
      name: '',
      sku: `SKU-${Date.now().toString().slice(-6)}`,
      barcode: '',
      category_id: '',
      brand: '',
      description: '',
      purchase_price: 0,
      selling_price: 0,
      tax_percentage: 0,
      unit: 'pcs',
      min_stock: 5,
      initial_stock: 0,
    });
    setProductModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setImageFile(null);
    setVariants(
      (product.variants || []).map((v) => ({
        id: v.id,
        name: v.name,
        sku: v.sku,
        barcode: v.barcode || '',
        size: v.size || '',
        color: v.color || '',
        unit: v.unit || product.unit,
        purchase_price: v.purchase_price,
        selling_price: v.selling_price,
      }))
    );
    reset({
      name: product.name,
      sku: product.sku,
      barcode: product.barcode || '',
      category_id: product.category_id || '',
      brand: product.brand || '',
      description: product.description || '',
      purchase_price: product.purchase_price,
      selling_price: product.selling_price,
      tax_percentage: product.tax_percentage,
      unit: product.unit,
      min_stock: product.min_stock,
      initial_stock: product.current_stock || 0,
    });
    setProductModalOpen(true);
  };

  const saveProductMutation = useMutation({
    mutationFn: async (values) => {
      let imageUrl = editingProduct?.image_url || null;
      if (imageFile) {
        imageUrl = await uploadFileToBucket({
          bucket: 'product-images',
          folder: organization.id,
          file: imageFile,
        });
      }

      const payload = {
        organization_id: organization.id,
        store_id: currentStore?.id || null,
        category_id: values.category_id || null,
        name: values.name,
        sku: values.sku,
        barcode: values.barcode || null,
        brand: values.brand || null,
        description: values.description || null,
        purchase_price: values.purchase_price,
        selling_price: values.selling_price,
        tax_percentage: values.tax_percentage,
        unit: values.unit,
        min_stock: values.min_stock,
        image_url: imageUrl,
        has_variants: variants.length > 0,
      };

      let prodId = editingProduct?.id;
      if (editingProduct) {
        const { error: updErr } = await supabase.from('products').update(payload).eq('id', prodId);
        if (updErr) throw updErr;
      } else {
        const { data: created, error: insErr } = await supabase.from('products').insert(payload).select('id').single();
        if (insErr) throw insErr;
        prodId = created.id;

        if (currentStore?.id && Number(values.initial_stock || 0) > 0) {
          const { error: invErr } = await supabase.rpc('adjust_inventory', {
            p_org_id: organization.id,
            p_store_id: currentStore.id,
            p_product_id: prodId,
            p_quantity_change: Number(values.initial_stock),
            p_movement_type: 'adjustment',
            p_notes: 'Opening stock on product creation',
          });
          if (invErr) throw invErr;
        }
      }

      // Sync variants if provided
      if (variants.length > 0 && prodId) {
        for (const v of variants) {
          const vPayload = {
            organization_id: organization.id,
            product_id: prodId,
            name: v.name || [v.size, v.color].filter(Boolean).join(' / ') || 'Variant',
            sku: v.sku || `${values.sku}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
            barcode: v.barcode || null,
            size: v.size || null,
            color: v.color || null,
            unit: v.unit || values.unit,
            purchase_price: Number(v.purchase_price || values.purchase_price),
            selling_price: Number(v.selling_price || values.selling_price),
          };
          if (v.id) {
            await supabase.from('product_variants').update(vPayload).eq('id', v.id);
          } else {
            await supabase.from('product_variants').insert(vPayload);
          }
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success(editingProduct ? 'Product updated' : 'Product created');
      setProductModalOpen(false);
    },
    onError: (err) => toast.error('Failed to save product', err.message),
  });

  const toggleArchiveMutation = useMutation({
    mutationFn: async (product) => {
      const { error: err } = await supabase
        .from('products')
        .update({ is_active: !product.is_active })
        .eq('id', product.id);
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success('Product status updated');
      setArchiveTarget(null);
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const addCategoryMutation = useMutation({
    mutationFn: async (name) => {
      const { error: err } = await supabase.from('categories').insert({
        organization_id: organization.id,
        name: name.trim(),
        slug: slugify(name),
      });
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      setNewCategoryName('');
      toast.success('Category added');
    },
    onError: (err) => toast.error('Category error', err.message),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: async (id) => {
      const { error: err } = await supabase.from('categories').delete().eq('id', id);
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      toast.success('Category removed');
    },
  });

  const handleExportCsv = () => {
    exportToCsv(
      'shopai-products.csv',
      enrichedProducts,
      [
        { label: 'Name', key: 'name' },
        { label: 'SKU', key: 'sku' },
        { label: 'Barcode', key: 'barcode' },
        { label: 'Category', accessor: (r) => r.category?.name || '' },
        { label: 'Brand', key: 'brand' },
        { label: 'Purchase Price', key: 'purchase_price' },
        { label: 'Selling Price', key: 'selling_price' },
        { label: 'Tax %', key: 'tax_percentage' },
        { label: 'Current Stock', key: 'current_stock' },
        { label: 'Unit', key: 'unit' },
      ]
    );
  };

  if (error) return <ErrorState title="Unable to load products" message={error.message} onRetry={refetch} />;

  const columns = [
    {
      key: 'name',
      label: 'Product',
      sortable: true,
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.image_url ? (
            <img src={row.image_url} alt={row.name} className="h-9 w-9 rounded-lg object-cover border border-[#E2E8F0]" />
          ) : (
            <div className="h-9 w-9 rounded-lg bg-[#F1F5F9] text-[#64748B] flex items-center justify-center shrink-0">
              <Package className="h-4 w-4" />
            </div>
          )}
          <div>
            <p className="font-medium text-[#0F172A]">{row.name}</p>
            <p className="text-xs text-[#64748B]">
              SKU: {row.sku} {row.barcode ? `• ${row.barcode}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      render: (row) => row.category?.name || <span className="text-[#94A3B8]">Uncategorized</span>,
    },
    {
      key: 'purchase_price',
      label: 'Cost Price',
      sortable: true,
      align: 'right',
      render: (row) => formatCurrency(row.purchase_price, currency),
    },
    {
      key: 'selling_price',
      label: 'Selling Price',
      sortable: true,
      align: 'right',
      render: (row) => <span className="font-medium">{formatCurrency(row.selling_price, currency)}</span>,
    },
    {
      key: 'current_stock',
      label: 'Stock',
      sortable: true,
      align: 'right',
      render: (row) => (
        <Badge
          tone={
            row.current_stock <= 0 ? 'danger' : row.current_stock <= row.min_stock ? 'warning' : 'success'
          }
        >
          {row.current_stock} {row.unit}
        </Badge>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => navigate(`/app/products/${row.id}`)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
            title="View details"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => openEditModal(row)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            title="Edit product"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setArchiveTarget(row)}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
            title={row.is_active ? 'Archive product' : 'Restore product'}
          >
            <Archive className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Products & Catalog</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Manage SKUs, barcodes, tax rates, variants, and opening stock
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" icon={FolderPlus} onClick={() => setCategoryModalOpen(true)}>
            Categories
          </Button>
          <Button variant="secondary" size="sm" icon={Upload} onClick={() => setCsvImportOpen(true)}>
            Bulk Import CSV
          </Button>
          <Button variant="secondary" size="sm" icon={Download} onClick={handleExportCsv}>
            Export CSV
          </Button>
          <Button size="sm" icon={Plus} onClick={openCreateModal}>
            Add Product
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={enrichedProducts}
        loading={isLoading}
        searchPlaceholder="Search by product name, SKU, or barcode..."
        searchKeys={['name', 'sku', 'barcode', 'brand']}
        emptyTitle="No products yet"
        emptyDescription="Add your first product manually or import a CSV catalog."
        emptyAction={
          <Button size="sm" icon={Plus} onClick={openCreateModal}>
            Add Product
          </Button>
        }
        toolbarExtra={
          <div className="flex items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs text-[#0F172A]"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-white text-xs text-[#0F172A]"
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        }
      />

      {/* Add / Edit Product Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setProductModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="product-form" loading={isSubmitting || saveProductMutation.isPending}>
              {editingProduct ? 'Save Changes' : 'Create Product'}
            </Button>
          </>
        }
      >
        <form id="product-form" onSubmit={handleSubmit((v) => saveProductMutation.mutate(v))} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Product Name" required error={errors.name?.message} {...register('name')} />
            <Input label="SKU" required error={errors.sku?.message} {...register('sku')} />
            <Input label="Barcode (EAN/UPC)" placeholder="8901234567890" {...register('barcode')} />
            <Select
              label="Category"
              placeholder="Select category"
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              {...register('category_id')}
            />
            <Input label="Brand" placeholder="Optional" {...register('brand')} />
            <Select
              label="Unit"
              options={['pcs', 'kg', 'g', 'ltr', 'ml', 'box', 'pack', 'dozen', 'm']}
              {...register('unit')}
            />
            <Input
              label="Purchase Price"
              type="number"
              step="0.01"
              required
              error={errors.purchase_price?.message}
              {...register('purchase_price')}
            />
            <Input
              label="Selling Price"
              type="number"
              step="0.01"
              required
              error={errors.selling_price?.message}
              {...register('selling_price')}
            />
            <Input
              label="Tax Percentage (%)"
              type="number"
              step="0.01"
              error={errors.tax_percentage?.message}
              {...register('tax_percentage')}
            />
            <Input label="Minimum Stock Alert" type="number" step="1" {...register('min_stock')} />
            {!editingProduct && (
              <Input
                label={`Opening Stock (${currentStore?.name || 'Store'})`}
                type="number"
                step="0.01"
                {...register('initial_stock')}
              />
            )}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#0F172A]">Product Image</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-[#64748B] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#E2E8F0] file:bg-white file:text-xs file:font-medium"
              />
            </div>
          </div>

          <Textarea label="Description" rows={2} {...register('description')} />

          {/* Variants Builder */}
          <div className="pt-3 border-t border-[#E2E8F0]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#0F172A]">Product Variants (Size / Color / Unit)</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setVariants((prev) => [
                    ...prev,
                    { name: '', sku: '', size: '', color: '', unit: 'pcs', purchase_price: 0, selling_price: 0 },
                  ])
                }
              >
                + Add Variant
              </Button>
            </div>
            {variants.map((v, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 mb-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <input
                  placeholder="Size (e.g. M)"
                  value={v.size}
                  onChange={(e) => {
                    const copy = [...variants];
                    copy[idx].size = e.target.value;
                    setVariants(copy);
                  }}
                  className="h-8 px-2 rounded border border-[#E2E8F0] text-xs bg-white"
                />
                <input
                  placeholder="Color"
                  value={v.color}
                  onChange={(e) => {
                    const copy = [...variants];
                    copy[idx].color = e.target.value;
                    setVariants(copy);
                  }}
                  className="h-8 px-2 rounded border border-[#E2E8F0] text-xs bg-white"
                />
                <input
                  placeholder="Variant SKU"
                  value={v.sku}
                  onChange={(e) => {
                    const copy = [...variants];
                    copy[idx].sku = e.target.value;
                    setVariants(copy);
                  }}
                  className="h-8 px-2 rounded border border-[#E2E8F0] text-xs bg-white"
                />
                <input
                  type="number"
                  placeholder="Cost"
                  value={v.purchase_price}
                  onChange={(e) => {
                    const copy = [...variants];
                    copy[idx].purchase_price = e.target.value;
                    setVariants(copy);
                  }}
                  className="h-8 px-2 rounded border border-[#E2E8F0] text-xs bg-white"
                />
                <input
                  type="number"
                  placeholder="Price"
                  value={v.selling_price}
                  onChange={(e) => {
                    const copy = [...variants];
                    copy[idx].selling_price = e.target.value;
                    setVariants(copy);
                  }}
                  className="h-8 px-2 rounded border border-[#E2E8F0] text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => setVariants(variants.filter((_, i) => i !== idx))}
                  className="h-8 px-2 rounded border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#DC2626] cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </form>
      </Modal>

      {/* Categories Modal */}
      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title="Manage Product Categories"
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="New category name"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              containerClassName="flex-1"
            />
            <Button
              size="md"
              disabled={!newCategoryName.trim()}
              loading={addCategoryMutation.isPending}
              onClick={() => addCategoryMutation.mutate(newCategoryName)}
            >
              Add
            </Button>
          </div>
          <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-[10px]">
            {categories.length === 0 ? (
              <p className="p-4 text-xs text-[#64748B] text-center">No categories added yet.</p>
            ) : (
              categories.map((cat) => (
                <div key={cat.id} className="px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-sm text-[#0F172A]">{cat.name}</span>
                  <button
                    type="button"
                    onClick={() => deleteCategoryMutation.mutate(cat.id)}
                    className="text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      <BulkCsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        organizationId={organization?.id}
        storeId={currentStore?.id}
        storeName={currentStore?.name}
        categories={categories}
        existingProducts={products}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => toggleArchiveMutation.mutate(archiveTarget)}
        title={archiveTarget?.is_active ? 'Archive Product' : 'Restore Product'}
        description={`Are you sure you want to ${archiveTarget?.is_active ? 'archive' : 'restore'} "${archiveTarget?.name}"? Financial and movement history will be preserved.`}
        confirmText={archiveTarget?.is_active ? 'Archive' : 'Restore'}
        variant={archiveTarget?.is_active ? 'danger' : 'primary'}
        loading={toggleArchiveMutation.isPending}
      />
    </div>
  );
}
