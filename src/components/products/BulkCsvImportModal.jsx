import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Papa from 'papaparse';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Badge, Button, Modal, useToast } from '../common';
import { supabase } from '../../integrations/supabase/client';
import { slugify } from '../../utils/formatters';

export const DEMO_CSV_CONTENT = `name,sku,barcode,category,brand,description,purchase_price,selling_price,tax_percentage,unit,min_stock,stock
Assam Gold Tea 500g,SKU-TEA-500,8901030750011,Beverages,Tata Tea,Premium Assam loose leaf tea pack,185,240,5,pack,10,45
Basmati Rice 5kg,SKU-RICE-5KG,8901030750028,Staples & Grains,India Gate,Aged classic basmati rice 5kg bag,460,575,5,pack,8,30
Hand Sanitizer 200ml,SKU-SAN-200,8901030750035,Personal Care,Dettol,70% alcohol instant hand sanitizer,72,99,18,pcs,15,60
Extra Virgin Olive Oil 1L,SKU-OIL-1L,8901030750042,Cooking Oils,Figaro,Cold pressed extra virgin olive oil,690,899,5,ltr,5,18
Whole Wheat Atta 10kg,SKU-ATTA-10KG,8901030750059,Staples & Grains,Aashirvaad,Chakki fresh whole wheat flour,340,420,0,pack,10,40
Arabica Instant Coffee 100g,SKU-COF-100,8901030750066,Beverages,Nescafe,Freeze dried 100% arabica coffee jar,210,285,18,pcs,12,35
Dishwash Liquid Gel 750ml,SKU-DISH-750,8901030750073,Household,Vim,Lemon concentrated dishwashing gel,115,155,18,pcs,10,50
Almond Roasted Pack 250g,SKU-ALM-250,8901030750080,Snacks & Dry Fruits,Happilo,California roasted salted almonds,245,325,12,pack,6,25`;

const CSV_COLUMNS_SPEC = [
  { col: 'name', req: true, example: 'Assam Gold Tea 500g' },
  { col: 'sku', req: true, example: 'SKU-TEA-500 (Unique)' },
  { col: 'barcode', req: false, example: '8901030750011' },
  { col: 'category', req: false, example: 'Beverages (auto-created if new)' },
  { col: 'brand', req: false, example: 'Tata Tea' },
  { col: 'description', req: false, example: 'Optional details' },
  { col: 'purchase_price', req: false, example: '185' },
  { col: 'selling_price', req: true, example: '240' },
  { col: 'tax_percentage', req: false, example: '5 (0–100)' },
  { col: 'unit', req: false, example: 'pcs / kg / ltr / pack' },
  { col: 'min_stock', req: false, example: '10' },
  { col: 'stock', req: false, example: '45 (Opening stock for active store)' },
];

export function BulkCsvImportModal({
  open,
  onClose,
  organizationId,
  storeId,
  storeName,
  categories = [],
  existingProducts = [],
}) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [parseError, setParseError] = useState('');
  const [importSummary, setImportSummary] = useState(null);

  const existingSkus = useMemo(
    () => new Set(existingProducts.map((p) => String(p.sku || '').trim().toLowerCase())),
    [existingProducts]
  );

  const validatedRows = useMemo(() => {
    const seenSkus = new Set();
    return parsedRows.map((raw, index) => {
      const name = String(raw.name || '').trim();
      const sku = String(raw.sku || '').trim();
      const barcode = String(raw.barcode || '').trim();
      const category = String(raw.category || '').trim();
      const brand = String(raw.brand || '').trim();
      const description = String(raw.description || '').trim();
      const purchasePrice = Number(raw.purchase_price || 0);
      const sellingPrice = Number(raw.selling_price || 0);
      const taxPct = Number(raw.tax_percentage || 0);
      const unit = String(raw.unit || 'pcs').trim() || 'pcs';
      const minStock = Number(raw.min_stock ?? 5);
      const stock = Number(raw.stock || 0);

      const errors = [];
      if (!name) errors.push('Missing name');
      if (!sku) errors.push('Missing SKU');
      else {
        const lowerSku = sku.toLowerCase();
        if (existingSkus.has(lowerSku)) errors.push('SKU already exists');
        else if (seenSkus.has(lowerSku)) errors.push('Duplicate SKU in CSV');
        seenSkus.add(lowerSku);
      }

      if (Number.isNaN(purchasePrice) || purchasePrice < 0) errors.push('Invalid purchase_price');
      if (Number.isNaN(sellingPrice) || sellingPrice < 0) errors.push('Invalid selling_price');
      if (Number.isNaN(taxPct) || taxPct < 0 || taxPct > 100) errors.push('Invalid tax_percentage');
      if (Number.isNaN(minStock) || minStock < 0) errors.push('Invalid min_stock');
      if (Number.isNaN(stock) || stock < 0) errors.push('Invalid stock');

      return {
        rowNumber: index + 2,
        name,
        sku,
        barcode,
        category,
        brand,
        description,
        purchase_price: purchasePrice,
        selling_price: sellingPrice,
        tax_percentage: taxPct,
        unit,
        min_stock: minStock,
        stock,
        errors,
        isValid: errors.length === 0,
      };
    });
  }, [parsedRows, existingSkus]);

  const validRows = useMemo(() => validatedRows.filter((r) => r.isValid), [validatedRows]);
  const invalidRows = useMemo(() => validatedRows.filter((r) => !r.isValid), [validatedRows]);

  const handleDownloadDemo = () => {
    const blob = new Blob([DEMO_CSV_CONTENT], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'shopai-products-demo.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFileName(file.name);
    setParseError('');
    setImportSummary(null);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, '_'),
      complete: (results) => {
        if (results.errors?.length) {
          setParseError(results.errors[0].message || 'Unable to parse CSV file.');
          setParsedRows([]);
          return;
        }
        setParsedRows(results.data || []);
      },
      error: (err) => {
        setParseError(err.message || 'Failed to read CSV file.');
        setParsedRows([]);
      },
    });
  };

  const importMutation = useMutation({
    mutationFn: async () => {
      if (validRows.length === 0) throw new Error('No valid rows to import.');

      // Build lookup of existing categories (case-insensitive)
      const catMap = new Map();
      categories.forEach((c) => {
        catMap.set(String(c.name).trim().toLowerCase(), c.id);
      });

      let importedCount = 0;
      const failedRows = [];

      for (const row of validRows) {
        try {
          let categoryId = null;
          if (row.category) {
            const key = row.category.toLowerCase();
            if (catMap.has(key)) {
              categoryId = catMap.get(key);
            } else {
              const { data: createdCat, error: catErr } = await supabase
                .from('categories')
                .insert({
                  organization_id: organizationId,
                  name: row.category,
                  slug: `${slugify(row.category)}-${Math.random().toString(36).slice(2, 5)}`,
                })
                .select('id')
                .single();
              if (!catErr && createdCat) {
                categoryId = createdCat.id;
                catMap.set(key, createdCat.id);
              }
            }
          }

          const { data: createdProd, error: prodErr } = await supabase
            .from('products')
            .insert({
              organization_id: organizationId,
              store_id: storeId || null,
              category_id: categoryId,
              name: row.name,
              sku: row.sku,
              barcode: row.barcode || null,
              brand: row.brand || null,
              description: row.description || null,
              purchase_price: row.purchase_price,
              selling_price: row.selling_price,
              tax_percentage: row.tax_percentage,
              unit: row.unit,
              min_stock: row.min_stock,
            })
            .select('id')
            .single();

          if (prodErr) throw prodErr;

          if (storeId && row.stock > 0) {
            const { error: invErr } = await supabase.rpc('adjust_inventory', {
              p_org_id: organizationId,
              p_store_id: storeId,
              p_product_id: createdProd.id,
              p_quantity_change: row.stock,
              p_movement_type: 'adjustment',
              p_notes: `CSV bulk import (${fileName})`,
            });
            if (invErr) throw invErr;
          }

          importedCount += 1;
        } catch (err) {
          failedRows.push({ rowNumber: row.rowNumber, sku: row.sku, message: err.message });
        }
      }

      return { importedCount, failedRows };
    },
    onSuccess: (summary) => {
      setImportSummary(summary);
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-list'] });
      queryClient.invalidateQueries({ queryKey: ['pos-catalog'] });
      if (summary.importedCount > 0) {
        toast.success(`Imported ${summary.importedCount} product(s)`);
      }
      if (summary.failedRows.length > 0) {
        toast.warning(`${summary.failedRows.length} row(s) failed during import`);
      }
    },
    onError: (err) => toast.error('Import failed', err.message),
  });

  const handleClose = () => {
    setFileName('');
    setParsedRows([]);
    setParseError('');
    setImportSummary(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Bulk Add Products via CSV"
      subtitle={`Opening stock from the "stock" column will be added to: ${storeName || 'Active Store'}`}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose}>
            Close
          </Button>
          <Button
            icon={Upload}
            disabled={validRows.length === 0 || importMutation.isPending}
            loading={importMutation.isPending}
            onClick={() => importMutation.mutate()}
          >
            Import {validRows.length} Valid Product{validRows.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Step 1: CSV Format & Demo CSV Download */}
        <div className="p-4 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A] uppercase tracking-wider">
                Required CSV Format
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Download the demo CSV template below, edit it in Excel or Google Sheets, and upload it here.
              </p>
            </div>
            <Button variant="secondary" size="sm" icon={Download} onClick={handleDownloadDemo}>
              Download Demo CSV
            </Button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-[11px]">
            {CSV_COLUMNS_SPEC.map((item) => (
              <div key={item.col} className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                <div className="flex items-center justify-between gap-1">
                  <code className="font-semibold text-[#2563EB]">{item.col}</code>
                  {item.req && <span className="text-[10px] font-medium text-[#DC2626]">Required</span>}
                </div>
                <p className="text-[#64748B] mt-0.5 truncate" title={item.example}>
                  {item.example}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Step 2: File Picker */}
        <label className="flex flex-col items-center justify-center p-6 rounded-[12px] border-2 border-dashed border-[#CBD5E1] bg-white hover:border-[#2563EB] transition-colors cursor-pointer text-center">
          <FileSpreadsheet className="h-7 w-7 text-[#2563EB] mb-2" />
          <p className="text-sm font-medium text-[#0F172A]">
            {fileName ? `Selected: ${fileName}` : 'Click to select a .csv file'}
          </p>
          <p className="text-xs text-[#64748B] mt-0.5">
            Supports UTF-8 CSV with header row (`name, sku, selling_price, ...`)
          </p>
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileChange} />
        </label>

        {parseError && (
          <div className="p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {importSummary && (
          <div className="p-3.5 rounded-[10px] bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#16A34A] space-y-1">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              <span>
                Import finished: {importSummary.importedCount} product(s) created
                {importSummary.failedRows.length > 0 ? `, ${importSummary.failedRows.length} failed` : ''}.
              </span>
            </div>
            {importSummary.failedRows.map((f) => (
              <p key={f.rowNumber} className="text-[#DC2626]">
                Row {f.rowNumber} ({f.sku}): {f.message}
              </p>
            ))}
          </div>
        )}

        {/* Step 3: Live Preview */}
        {validatedRows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0F172A]">
                Preview ({validatedRows.length} rows detected)
              </span>
              <div className="flex items-center gap-2">
                <Badge tone="success">{validRows.length} Ready</Badge>
                {invalidRows.length > 0 && <Badge tone="danger">{invalidRows.length} Skipped / Invalid</Badge>}
              </div>
            </div>

            <div className="max-h-64 overflow-auto border border-[#E2E8F0] rounded-[10px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] sticky top-0">
                  <tr className="text-[#64748B]">
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">SKU</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="px-3 py-2 text-right">Stock</th>
                    <th className="px-3 py-2">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {validatedRows.map((r) => (
                    <tr key={r.rowNumber} className={r.isValid ? 'bg-white' : 'bg-[#FEF2F2]/50'}>
                      <td className="px-3 py-2 text-[#64748B]">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-medium text-[#0F172A]">{r.name || '—'}</td>
                      <td className="px-3 py-2 font-mono">{r.sku || '—'}</td>
                      <td className="px-3 py-2">{r.category || '—'}</td>
                      <td className="px-3 py-2 text-right">{r.selling_price}</td>
                      <td className="px-3 py-2 text-right">
                        {r.stock} {r.unit}
                      </td>
                      <td className="px-3 py-2">
                        {r.isValid ? (
                          <Badge tone="success">Ready</Badge>
                        ) : (
                          <span className="text-[#DC2626] font-medium">{r.errors.join(', ')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
