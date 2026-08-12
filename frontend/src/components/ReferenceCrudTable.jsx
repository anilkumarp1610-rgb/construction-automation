import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import Pagination from '@/components/Pagination';
import ExportButton from '@/components/ExportButton';
import SearchInput from '@/components/SearchInput';
import SortableHeader from '@/components/SortableHeader';
import { TableSkeleton } from '@/components/ui/skeleton';
import { usePagination } from '@/hooks/usePagination';
import { useSort } from '@/hooks/useSort';
import { parseCsv } from '@/lib/exportData';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';

function emptyValues(fields) {
  const values = {};
  for (const f of fields) values[f.key] = f.type === 'checkbox' ? false : '';
  return values;
}

function matchesQuery(row, fields, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return fields.some((f) => String(row[f.key] ?? '').toLowerCase().includes(q));
}

/**
 * Config-driven CRUD table for a single reference-data table: list + search + sort +
 * pagination + bulk select/actions + CSV import/export + create/edit dialog + a
 * dedicated Active switch column (every reference table carries is_active).
 */
export default function ReferenceCrudTable({ title, description, fields, rows, sources, api, onChanged, onError, loading }) {
  const toast = useToast();
  const confirm = useConfirm();
  const fileInputRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [values, setValues] = useState(emptyValues(fields));
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [localRows, setLocalRows] = useState(rows);

  useEffect(() => setLocalRows(rows), [rows]);

  const displayFields = useMemo(() => fields.filter((f) => f.key !== 'source_id'), [fields]);

  const filteredRows = useMemo(
    () => localRows.filter((r) => matchesQuery(r, displayFields, query)),
    [localRows, displayFields, query]
  );
  const { sortKey, sortDir, toggleSort, sortedRows } = useSort(filteredRows);
  const { page, setPage, pageSize, setPageSize, pageCount, total, paginatedRows } = usePagination(sortedRows);

  function openCreate() {
    setEditingRow(null);
    setValues(emptyValues(fields));
    setOpen(true);
  }

  function openEdit(row) {
    setEditingRow(row);
    const next = {};
    for (const f of fields) next[f.key] = row[f.key] ?? (f.type === 'checkbox' ? false : '');
    setValues(next);
    setOpen(true);
  }

  function buildPayload() {
    const payload = {};
    for (const f of fields) {
      const raw = values[f.key];
      if (f.type === 'number') payload[f.key] = raw === '' ? null : Number(raw);
      else if (f.type === 'source') payload[f.key] = raw ? Number(raw) : null;
      else payload[f.key] = raw;
    }
    return payload;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = buildPayload();
      if (editingRow) await api.update(editingRow.id, payload);
      else await api.create({ ...payload, is_active: true });
      setOpen(false);
      toast(editingRow ? `${title} updated` : `${title} created`);
      onChanged();
    } catch (err) {
      onError(err.message);
      toast(err.message, { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(row) {
    const next = !row.is_active;
    setLocalRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, is_active: next } : r)));
    try {
      await api.update(row.id, { is_active: next });
      onChanged();
    } catch (err) {
      setLocalRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, is_active: row.is_active } : r)));
      toast(err.message, { variant: 'error' });
    }
  }

  async function handleDelete(row) {
    const ok = await confirm(`Delete this ${title.toLowerCase()} record? This cannot be undone.`, {
      title: `Delete ${title}`,
      confirmLabel: 'Delete',
      variant: 'destructive'
    });
    if (!ok) return;
    try {
      await api.remove(row.id);
      toast(`${title} deleted`);
      onChanged();
    } catch (err) {
      onError(err.message);
      toast(err.message, { variant: 'error' });
    }
  }

  function toggleSelect(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllOnPage() {
    setSelected((prev) => {
      const pageIds = paginatedRows.map((r) => r.id);
      const allSelected = pageIds.every((id) => prev.has(id));
      const next = new Set(prev);
      pageIds.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  }

  async function bulkSetActive(isActive) {
    const ids = [...selected];
    try {
      await Promise.all(ids.map((id) => api.update(id, { is_active: isActive })));
      toast(`${ids.length} record${ids.length === 1 ? '' : 's'} ${isActive ? 'activated' : 'deactivated'}`);
      setSelected(new Set());
      onChanged();
    } catch (err) {
      toast(err.message, { variant: 'error' });
    }
  }

  async function bulkDelete() {
    const ids = [...selected];
    const ok = await confirm(`Delete ${ids.length} selected record${ids.length === 1 ? '' : 's'}? This cannot be undone.`, {
      title: 'Bulk delete',
      confirmLabel: 'Delete',
      variant: 'destructive'
    });
    if (!ok) return;
    try {
      await Promise.all(ids.map((id) => api.remove(id)));
      toast(`${ids.length} record${ids.length === 1 ? '' : 's'} deleted`);
      setSelected(new Set());
      onChanged();
    } catch (err) {
      toast(err.message, { variant: 'error' });
    }
  }

  async function handleCsvImport(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsv(text);
    if (parsed.length === 0) {
      toast('No rows found in CSV', { variant: 'error' });
      return;
    }
    let ok = 0;
    let failed = 0;
    for (const csvRow of parsed) {
      const payload = { is_active: true };
      for (const f of fields) {
        if (f.key === 'source_id') {
          const match = sources.find((s) => s.code === csvRow.source_code || s.name === csvRow.source) || sources[0];
          payload.source_id = match?.id;
          continue;
        }
        const raw = csvRow[f.key] ?? csvRow[f.label];
        if (raw === undefined) continue;
        if (f.type === 'number') payload[f.key] = raw === '' ? null : Number(raw);
        else if (f.type === 'checkbox') payload[f.key] = raw === 'true' || raw === '1';
        else payload[f.key] = raw;
      }
      try {
        await api.create(payload);
        ok++;
      } catch {
        failed++;
      }
    }
    toast(`Imported ${ok} record${ok === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}`, { variant: failed ? 'error' : 'success' });
    onChanged();
  }

  const exportColumns = [...displayFields.map((f) => ({ key: f.key, label: f.label })), { key: 'is_active', label: 'Active' }];
  const allOnPageSelected = paginatedRows.length > 0 && paginatedRows.every((r) => selected.has(r.id));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        <div className="flex items-center gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder={`Search ${title.toLowerCase()}…`} className="w-48" />
          <ExportButton rows={localRows} filename={title.toLowerCase().replace(/\s+/g, '-')} columns={exportColumns} sheetName={title} />
          <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleCsvImport} />
          <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Import CSV
          </Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <Button size="sm" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> New</Button>
            {open && (
              <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingRow ? `Edit ${title}` : `New ${title}`}</DialogTitle>
                  <DialogDescription>{editingRow ? 'Update this record.' : `Add a new ${title.toLowerCase()} record.`}</DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  {fields.map((f) => (
                    <div key={f.key} className="flex flex-col gap-1.5">
                      <Label htmlFor={f.key}>{f.label}</Label>
                      {f.type === 'source' ? (
                        <Select value={String(values[f.key] || '')} onValueChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}>
                          <SelectTrigger><SelectValue placeholder="Select source" /></SelectTrigger>
                          <SelectContent>
                            {sources.map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : f.type === 'textarea' ? (
                        <Textarea
                          id={f.key}
                          required={f.required}
                          value={values[f.key]}
                          onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        />
                      ) : f.type === 'checkbox' ? (
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={!!values[f.key]}
                            onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.checked }))}
                          />
                          {f.checkboxLabel || 'Yes'}
                        </label>
                      ) : (
                        <Input
                          id={f.key}
                          type={f.type === 'number' ? 'number' : 'text'}
                          step={f.step}
                          required={f.required}
                          value={values[f.key]}
                          onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        />
                      )}
                    </div>
                  ))}
                  <Button type="submit" disabled={submitting}>{submitting ? 'Saving…' : editingRow ? 'Save Changes' : 'Create'}</Button>
                </form>
              </DialogContent>
            )}
          </Dialog>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium">{selected.size} selected</span>
          <Button size="sm" variant="outline" onClick={() => bulkSetActive(true)}>Activate</Button>
          <Button size="sm" variant="outline" onClick={() => bulkSetActive(false)}>Deactivate</Button>
          <Button size="sm" variant="destructive" onClick={bulkDelete}>Delete</Button>
          <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-border">
        {loading ? (
          <TableSkeleton columns={displayFields.length + 2} />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-muted-foreground">
              <tr>
                <th className="w-8 px-3 py-2">
                  <input type="checkbox" checked={allOnPageSelected} onChange={toggleSelectAllOnPage} />
                </th>
                {displayFields.map((f) => (
                  <SortableHeader key={f.key} label={f.label} sortKeyName={f.key} sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                ))}
                <th className="px-3 py-2">Active</th>
                <th className="px-3 py-2">Created / Updated</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-3 py-2">
                    <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggleSelect(row.id)} />
                  </td>
                  {displayFields.map((f) => (
                    <td key={f.key} className="max-w-xs px-3 py-2">
                      {f.type === 'checkbox'
                        ? (row[f.key] ? 'Yes' : 'No')
                        : f.type === 'textarea'
                          ? <span className="line-clamp-2 block">{row[f.key]}</span>
                          : String(row[f.key] ?? '—')}
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    <Switch checked={!!row.is_active} onCheckedChange={() => toggleActive(row)} />
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    <div>{row.created_at ? new Date(row.created_at).toLocaleDateString() : '—'}{row.created_by ? ` · user #${row.created_by}` : ''}</div>
                    {row.updated_at && (
                      <div>upd {new Date(row.updated_at).toLocaleDateString()}{row.updated_by ? ` · user #${row.updated_by}` : ''}</div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <button onClick={() => openEdit(row)} className="text-muted-foreground hover:text-primary">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button onClick={() => handleDelete(row)} className="text-muted-foreground hover:text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={displayFields.length + 3} className="px-3 py-6 text-center text-muted-foreground">
                    {query ? 'No records match your search.' : 'No records yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
      <Pagination page={page} pageSize={pageSize} pageCount={pageCount} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} />
    </div>
  );
}
