import { useEffect, useMemo, useState } from 'react';
import { Sparkles, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import SegmentedControl from '@/components/SegmentedControl';
import SearchInput from '@/components/SearchInput';
import SortableHeader from '@/components/SortableHeader';
import Pagination from '@/components/Pagination';
import ExportButton from '@/components/ExportButton';
import { TableSkeleton } from '@/components/ui/skeleton';
import MarkdownPreview from '@/components/MarkdownPreview';
import SpecEditorDialog from '@/components/SpecEditorDialog';
import { usePagination } from '@/hooks/usePagination';
import { useSort } from '@/hooks/useSort';
import { api } from '@/api/client';
import { useToast } from '@/context/ToastContext';

const TYPES = [
  { value: 'concise', label: 'Concise' },
  { value: 'semi_detailed', label: 'Semi-Detailed' },
  { value: 'detailed', label: 'Detailed' }
];

const VIEW_OPTIONS = [
  { value: 'cards', label: 'Default View' },
  { value: 'grid', label: 'Grid View' }
];

const statusVariant = { generated: 'default', approved: 'success', draft: 'secondary', error: 'destructive' };

const GRID_EXPORT_COLUMNS = [
  { key: 'type', label: 'Type' },
  { key: 'version', label: 'Version' },
  { key: 'status', label: 'Status' },
  { key: 'sources', label: 'Sources' },
  { key: 'generated_at', label: 'Generated At' }
];

function sourceLabels(spec) {
  const refs = spec.source_refs ? JSON.parse(spec.source_refs) : [];
  return refs.map((r) => r.item_no).join(', ');
}

export default function Specifications() {
  const toast = useToast();
  const [projects, setProjects] = useState([]);
  const [sorItems, setSorItems] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [sorItemId, setSorItemId] = useState('');
  const [type, setType] = useState('concise');
  const [specs, setSpecs] = useState([]);
  const [specsLoading, setSpecsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [editingSpec, setEditingSpec] = useState(null);
  const [viewMode, setViewMode] = useState('cards');
  const [query, setQuery] = useState('');

  useEffect(() => {
    api.projects.list().then(setProjects).catch((err) => setError(err.message));
    api.reference.sor.list().then(setSorItems).catch((err) => setError(err.message));
  }, []);

  function loadSpecs() {
    if (!projectId) return;
    setSpecsLoading(true);
    api.specifications.list(projectId).then(setSpecs).catch((err) => setError(err.message)).finally(() => setSpecsLoading(false));
  }

  useEffect(loadSpecs, [projectId]);

  async function handleGenerate() {
    if (!projectId || !sorItemId) { setError('Select a project and an SOR item first.'); return; }
    setGenerating(true);
    setError(null);
    try {
      await api.specifications.generate({ project_id: Number(projectId), sor_item_id: Number(sorItemId), type });
      toast('Specification generated');
      loadSpecs();
    } catch (err) {
      setError(err.message);
      toast(err.message, { variant: 'error' });
    } finally {
      setGenerating(false);
    }
  }

  const gridRows = useMemo(
    () => specs.map((s) => ({ ...s, sources: sourceLabels(s) })),
    [specs]
  );

  const filteredGridRows = useMemo(() => {
    if (!query.trim()) return gridRows;
    const q = query.toLowerCase();
    return gridRows.filter((s) =>
      [s.type, s.status, s.sources, s.content].some((v) => String(v ?? '').toLowerCase().includes(q))
    );
  }, [gridRows, query]);

  const { sortKey, sortDir, toggleSort, sortedRows } = useSort(filteredGridRows, 'generated_at');
  const { page, setPage, pageSize, setPageSize, pageCount, total, paginatedRows } = usePagination(sortedRows);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">SPECIFICATION DRAFTING</h1>
          <p className="text-sm text-muted-foreground">Retrieval-grounded specification generation from SOR reference data</p>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex min-w-[200px] flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">Project</label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
              <SelectContent>
                {projects.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-[260px] flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">SOR Item</label>
            <Select value={sorItemId} onValueChange={setSorItemId}>
              <SelectTrigger><SelectValue placeholder="Select SOR item" /></SelectTrigger>
              <SelectContent>
                {sorItems.filter((s) => s.is_active).map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.item_no} — {s.description.slice(0, 50)}…</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-[160px] flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">Type</label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleGenerate} disabled={generating}>
            <Sparkles className="h-4 w-4" /> {generating ? 'Generating…' : 'Generate Specification'}
          </Button>
        </CardContent>
      </Card>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl options={VIEW_OPTIONS} value={viewMode} onChange={setViewMode} />
        {viewMode === 'grid' && (
          <div className="flex items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search specifications…" className="w-64" />
            <ExportButton rows={filteredGridRows} filename="specifications" columns={GRID_EXPORT_COLUMNS} sheetName="Specifications" />
          </div>
        )}
      </div>

      {viewMode === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {specs.map((s) => {
            const sourceRefs = s.source_refs ? JSON.parse(s.source_refs) : [];
            return (
              <Card key={s.id}>
                <CardContent className="flex flex-col gap-2 p-4">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{s.type}</Badge>
                    <Badge variant="outline">v{s.version}</Badge>
                    <Badge variant={statusVariant[s.status] || 'secondary'}>{s.status}</Badge>
                    <button onClick={() => setEditingSpec(s)} className="ml-auto text-muted-foreground hover:text-primary" title="Edit">
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                  {sourceRefs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-muted-foreground">Sources:</span>
                      {sourceRefs.map((ref, i) => (
                        <Badge key={i} variant="outline">
                          {ref.item_no}{ref.additional_spec_ref ? ` · ${ref.additional_spec_ref}` : ''}
                        </Badge>
                      ))}
                    </div>
                  )}
                  <div className="max-h-40 overflow-y-auto">
                    <MarkdownPreview content={s.content} />
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {projectId && specs.length === 0 && (
            <p className="text-sm text-muted-foreground">No specifications generated yet for this project.</p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="overflow-x-auto rounded-md border border-border">
            {specsLoading ? (
              <TableSkeleton columns={6} />
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-secondary/50 text-left text-muted-foreground">
                  <tr>
                    <SortableHeader label="Type" sortKeyName="type" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <SortableHeader label="Version" sortKeyName="version" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <SortableHeader label="Status" sortKeyName="status" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <th className="px-3 py-2">Sources</th>
                    <th className="px-3 py-2">Content</th>
                    <SortableHeader label="Generated" sortKeyName="generated_at" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((s) => (
                    <tr key={s.id} className="border-t border-border">
                      <td className="px-3 py-2"><Badge variant="outline">{s.type}</Badge></td>
                      <td className="px-3 py-2">v{s.version}</td>
                      <td className="px-3 py-2"><Badge variant={statusVariant[s.status] || 'secondary'}>{s.status}</Badge></td>
                      <td className="px-3 py-2 text-muted-foreground">{s.sources || '—'}</td>
                      <td className="max-w-xs truncate px-3 py-2 text-muted-foreground">{s.content}</td>
                      <td className="px-3 py-2 text-muted-foreground">{s.generated_at ? new Date(s.generated_at).toLocaleDateString() : '—'}</td>
                      <td className="px-3 py-2">
                        <button onClick={() => setEditingSpec(s)} className="text-muted-foreground hover:text-primary" title="Edit">
                          <Pencil className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredGridRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                        {!projectId ? 'Select a project to see its specifications.' : query ? 'No specifications match your search.' : 'No specifications generated yet for this project.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
          <Pagination page={page} pageSize={pageSize} pageCount={pageCount} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </div>
      )}

      {editingSpec && (
        <SpecEditorDialog
          spec={editingSpec}
          onClose={() => setEditingSpec(null)}
          onSaved={() => { setEditingSpec(null); loadSpecs(); }}
        />
      )}
    </div>
  );
}
