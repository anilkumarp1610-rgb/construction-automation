import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Plus, FolderKanban, MapPin, Building2, CalendarClock, History, Trash2, RotateCcw, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import Pagination from '@/components/Pagination';
import ExportButton from '@/components/ExportButton';
import SearchInput from '@/components/SearchInput';
import SortableHeader from '@/components/SortableHeader';
import SegmentedControl from '@/components/SegmentedControl';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { TableSkeleton } from '@/components/ui/skeleton';
import { usePagination } from '@/hooks/usePagination';
import { useSort } from '@/hooks/useSort';
import ProjectFormDialog from '@/components/ProjectFormDialog';
import ProjectHistoryDialog from '@/components/ProjectHistoryDialog';
import { api } from '@/api/client';
import { cn } from '@/lib/utils';
import { PROJECT_TYPES } from '@/lib/constants';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';

const STATUS_BADGE_VARIANT = { active: 'success', inactive: 'destructive', deleted: 'outline' };
const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'deleted', label: 'Deleted' }
];
const EXPORT_COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'project_type', label: 'Type' },
  { key: 'location', label: 'Location' },
  { key: 'area_category', label: 'Area Category' },
  { key: 'status', label: 'Status' },
  { key: 'created_at', label: 'Created' }
];

export default function Projects() {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null); // null = create mode
  const [historyProject, setHistoryProject] = useState(null);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  function load() {
    setLoading(true);
    api.projects.list().then(setProjects).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }

  useEffect(load, []);

  function openCreate() {
    setEditingProject(null);
    setOpen(true);
  }

  function openEdit(project) {
    setEditingProject(project);
    setOpen(true);
  }

  function handleSaved() {
    setOpen(false);
    load();
  }

  async function setStatusOptimistic(project, status, successMessage) {
    setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, status } : p)));
    try {
      await api.projects.setStatus(project.id, status);
      toast(successMessage);
      load();
    } catch (err) {
      setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, status: project.status } : p)));
      toast(err.message, { variant: 'error' });
    }
  }

  async function handleDelete(project) {
    const ok = await confirm(`Delete "${project.name}"? It stays in history and can be restored — this does not remove the record.`, {
      title: 'Delete project',
      confirmLabel: 'Delete',
      variant: 'destructive'
    });
    if (!ok) return;
    setStatusOptimistic(project, 'deleted', `"${project.name}" deleted`);
  }

  function handleRestore(project) {
    setStatusOptimistic(project, 'active', `"${project.name}" restored`);
  }

  async function handleDuplicate(project) {
    try {
      const full = await api.projects.get(project.id);
      const payload = {
        name: `${full.name} (Copy)`,
        location: full.location,
        project_type: full.project_type,
        area_category: full.area_category,
        description: full.description,
        wings: (full.wings || []).map((w) => ({
          wing_name: w.wing_name,
          floors: w.floors.map((f) => ({ floor_number: f.floor_number, floor_label: f.floor_label, built_up_area_sqm: f.built_up_area_sqm }))
        }))
      };
      await api.projects.create(payload);
      toast(`Duplicated "${full.name}"`);
      load();
    } catch (err) {
      toast(err.message, { variant: 'error' });
    }
  }

  const stats = useMemo(() => {
    const byType = {};
    for (const p of projects) {
      const key = p.project_type || 'Unspecified';
      byType[key] = (byType[key] || 0) + 1;
    }
    const uniqueLocations = new Set(projects.filter((p) => p.location).map((p) => p.location)).size;
    const now = new Date();
    const thisMonth = projects.filter((p) => {
      const d = new Date(p.created_at);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).length;
    return { total: projects.length, byType, uniqueLocations, thisMonth };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    let rows = projects;
    if (typeFilter !== 'all') rows = rows.filter((p) => p.project_type === typeFilter);
    if (statusFilter !== 'all') rows = rows.filter((p) => p.status === statusFilter);
    if (query.trim()) {
      const q = query.toLowerCase();
      rows = rows.filter((p) =>
        [p.name, p.location, p.project_type, p.area_category, p.status].some((v) => String(v ?? '').toLowerCase().includes(q))
      );
    }
    return rows;
  }, [projects, query, typeFilter, statusFilter]);

  const { sortKey, sortDir, toggleSort, sortedRows } = useSort(filteredProjects, 'created_at');
  const { page, setPage, pageSize, setPageSize, pageCount, total, paginatedRows } = usePagination(sortedRows);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">PROJECTS</h1>
          <p className="text-sm text-muted-foreground">Manage your construction projects</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <Button onClick={openCreate}><Plus className="h-4 w-4" /> New Project</Button>
          {open && (
            <ProjectFormDialog project={editingProject} onClose={() => setOpen(false)} onSaved={handleSaved} />
          )}
        </Dialog>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
      )}

      {/* Dashboard */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-0">
            <CardTitle>Total Projects</CardTitle>
            <FolderKanban className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{stats.total}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-0">
            <CardTitle>By Type</CardTitle>
            <Building2 className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(stats.byType).length === 0 && <span className="text-sm text-muted-foreground">—</span>}
              {Object.entries(stats.byType).map(([type, count]) => (
                <Badge key={type} variant="outline">{type} · {count}</Badge>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-0">
            <CardTitle>Locations</CardTitle>
            <MapPin className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{stats.uniqueLocations}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-0">
            <CardTitle>Created This Month</CardTitle>
            <CalendarClock className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{stats.thisMonth}</div></CardContent>
        </Card>
      </div>

      {/* Grid */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search projects…" className="w-64" />
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {PROJECT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <SegmentedControl options={STATUS_FILTER_OPTIONS} value={statusFilter} onChange={setStatusFilter} />
          </div>
          <ExportButton rows={filteredProjects} filename="projects" columns={EXPORT_COLUMNS} sheetName="Projects" />
        </div>
        <div className="overflow-x-auto rounded-md border border-border">
          {loading ? (
            <TableSkeleton columns={6} />
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-left text-muted-foreground">
                <tr>
                  <SortableHeader label="Name" sortKeyName="name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                  <SortableHeader label="Type" sortKeyName="project_type" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                  <SortableHeader label="Location" sortKeyName="location" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                  <th className="px-3 py-2">Area Category</th>
                  <SortableHeader label="Status" sortKeyName="status" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                  <SortableHeader label="Created" sortKeyName="created_at" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {paginatedRows.map((p) => (
                  <tr key={p.id} className={cn('border-t border-border', p.status === 'deleted' && 'opacity-60')}>
                    <td className="px-3 py-2 font-medium">
                      <button onClick={() => navigate(`/projects/${p.id}`)} className="text-left hover:text-primary hover:underline">
                        {p.name}
                      </button>
                    </td>
                    <td className="px-3 py-2">{p.project_type && <Badge variant="outline">{p.project_type}</Badge>}</td>
                    <td className="px-3 py-2">{p.location || '—'}</td>
                    <td className="px-3 py-2">{p.area_category || '—'}</td>
                    <td className="px-3 py-2">
                      <Badge variant={STATUS_BADGE_VARIANT[p.status]}>{p.status}</Badge>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{new Date(p.created_at).toLocaleDateString()}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <button onClick={() => openEdit(p)} className="text-muted-foreground hover:text-primary" title="Edit">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => handleDuplicate(p)} className="text-muted-foreground hover:text-primary" title="Duplicate">
                          <Copy className="h-4 w-4" />
                        </button>
                        <button onClick={() => setHistoryProject(p)} className="text-muted-foreground hover:text-primary" title="History">
                          <History className="h-4 w-4" />
                        </button>
                        {p.status === 'deleted' ? (
                          <button onClick={() => handleRestore(p)} className="text-muted-foreground hover:text-primary" title="Restore">
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        ) : (
                          <button onClick={() => handleDelete(p)} className="text-muted-foreground hover:text-destructive" title="Delete">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredProjects.length === 0 && !error && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                      {query || typeFilter !== 'all' || statusFilter !== 'all'
                        ? 'No projects match the current filters.'
                        : 'No projects yet — create one to get started.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
        <Pagination page={page} pageSize={pageSize} pageCount={pageCount} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} />
      </div>

      {historyProject && <ProjectHistoryDialog project={historyProject} onClose={() => setHistoryProject(null)} />}
    </div>
  );
}
