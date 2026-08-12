import * as XLSX from 'xlsx';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// rows: array of plain objects; columns (optional): [{ key, label }] to control order/labels
export function exportToCsv(rows, filename, columns) {
  const cols = columns || Object.keys(rows[0] || {}).map((key) => ({ key, label: key }));
  const header = cols.map((c) => JSON.stringify(c.label)).join(',');
  const lines = rows.map((row) => cols.map((c) => JSON.stringify(row[c.key] ?? '')).join(','));
  const csv = [header, ...lines].join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportToXlsx(rows, filename, sheetName = 'Sheet1', columns) {
  const cols = columns || Object.keys(rows[0] || {}).map((key) => ({ key, label: key }));
  const data = rows.map((row) => {
    const out = {};
    for (const c of cols) out[c.label] = row[c.key];
    return out;
  });
  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

// Minimal RFC4180-ish CSV parser: handles quoted fields with embedded commas/newlines/escaped quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const [headerRow, ...dataRows] = rows;
  return dataRows
    .filter((r) => r.some((v) => v.trim() !== ''))
    .map((r) => Object.fromEntries(headerRow.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}
