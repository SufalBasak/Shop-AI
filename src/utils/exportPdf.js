import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDateTime } from './formatters';

export function exportTableToPdf({ title, subtitle, columns, rows, filename = 'report.pdf' }) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 14, 18);

  if (subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(subtitle, 14, 25);
  }

  autoTable(doc, {
    startY: subtitle ? 31 : 25,
    head: [columns.map((c) => c.label)],
    body: rows.map((r) =>
      columns.map((c) => (typeof c.accessor === 'function' ? String(c.accessor(r) ?? '') : String(r[c.key] ?? '')))
    ),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255 },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportInvoicePdf({ invoice, items, currency = 'INR' }) {
  const doc = new jsPDF();
  const store = invoice.store_snapshot || {};
  const customer = invoice.customer_snapshot || {};

  // Header
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(store.name || 'ShopAI Retail Store', 14, 20);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const storeMeta = [
    store.address,
    [store.city, store.state].filter(Boolean).join(', '),
    store.phone ? `Phone: ${store.phone}` : null,
    store.gstin ? `GSTIN: ${store.gstin}` : null,
  ].filter(Boolean);
  storeMeta.forEach((line, idx) => doc.text(line, 14, 27 + idx * 4.5));

  // Invoice metadata on right
  doc.setFontSize(13);
  doc.setTextColor(37, 99, 235);
  doc.text('TAX INVOICE', 196, 20, { align: 'right' });

  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`Invoice #: ${invoice.invoice_number}`, 196, 27, { align: 'right' });
  doc.text(`Date: ${formatDateTime(invoice.invoice_date || invoice.created_at)}`, 196, 32, { align: 'right' });
  doc.text(`Status: ${String(invoice.status || 'paid').toUpperCase()}`, 196, 37, { align: 'right' });

  // Customer block
  doc.setDrawColor(226, 232, 240);
  doc.line(14, 48, 196, 48);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO:', 14, 55);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(customer.full_name || 'Walk-in Customer', 14, 61);
  doc.setFontSize(9);
  if (customer.phone) doc.text(`Phone: ${customer.phone}`, 14, 66);
  if (customer.gstin) doc.text(`GSTIN: ${customer.gstin}`, 14, 71);

  autoTable(doc, {
    startY: 78,
    head: [['Item', 'Qty', 'Unit Price', 'Discount', 'Tax', 'Total']],
    body: (items || []).map((item) => [
      item.product_name,
      String(item.quantity),
      formatCurrency(item.unit_price, currency),
      formatCurrency(item.discount_amount || 0, currency),
      `${formatCurrency(item.tax_amount || 0, currency)} (${item.tax_percentage || 0}%)`,
      formatCurrency(item.line_total, currency),
    ]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  const finalY = (doc.lastAutoTable?.finalY || 120) + 10;
  doc.setFontSize(10);
  doc.text(`Subtotal: ${formatCurrency(invoice.subtotal, currency)}`, 196, finalY, { align: 'right' });
  doc.text(`Discount: -${formatCurrency(invoice.discount_amount || 0, currency)}`, 196, finalY + 6, { align: 'right' });
  doc.text(`Tax: ${formatCurrency(invoice.tax_amount || 0, currency)}`, 196, finalY + 12, { align: 'right' });
  doc.setFontSize(12);
  doc.setTextColor(37, 99, 235);
  doc.text(`Grand Total: ${formatCurrency(invoice.grand_total, currency)}`, 196, finalY + 20, { align: 'right' });

  doc.save(`${invoice.invoice_number}.pdf`);
}
