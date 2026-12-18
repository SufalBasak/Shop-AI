import Papa from 'papaparse';

export function exportToCsv(filename, rows, columns = null) {
  if (!rows || rows.length === 0) return;

  const formatted = columns
    ? rows.map((row) => {
        const obj = {};
        columns.forEach((col) => {
          obj[col.label || col.key] = typeof col.accessor === 'function' ? col.accessor(row) : row[col.key];
        });
        return obj;
      })
    : rows;

  const csv = Papa.unparse(formatted);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
