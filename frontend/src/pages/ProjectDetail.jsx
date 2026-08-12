import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Pencil, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Dialog } from '@/components/ui/dialog';
import FloorStackDiagram from '@/components/FloorStackDiagram';
import ProjectFormDialog from '@/components/ProjectFormDialog';
import ProjectHistoryDialog from '@/components/ProjectHistoryDialog';
import { api } from '@/api/client';

const STATUS_BADGE_VARIANT = { active: 'success', inactive: 'destructive', deleted: 'outline' };
const SPEC_STATUS_VARIANT = { generated: 'default', approved: 'default', draft: 'secondary', error: 'destructive' };

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [specs, setSpecs] = useState([]);
  const [rateAnalyses, setRateAnalyses] = useState([]);
  const [error, setError] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  function load() {
    api.projects.get(id).then(setProject).catch((err) => setError(err.message));
    api.specifications.list(id).then(setSpecs).catch(() => {});
    api.rateAnalysis.list(id).then(setRateAnalyses).catch(() => {});
  }

  useEffect(load, [id]);

  if (error) {
    return <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>;
  }
  if (!project) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  const totalBuiltUpArea = (project.wings || []).reduce(
    (sum, w) => sum + w.floors.reduce((s, f) => s + Number(f.built_up_area_sqm || 0), 0),
    0
  );
  const totalFloors = (project.wings || []).reduce((sum, w) => sum + w.floors.length, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/projects')} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-primary">{project.name}</h1>
              <Badge variant={STATUS_BADGE_VARIANT[project.status]}>{project.status}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{project.location || 'No location set'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setHistoryOpen(true)}><History className="h-4 w-4" /> History</Button>
          <Dialog open={editOpen} onOpenChange={setEditOpen}>
            <Button onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" /> Edit</Button>
            {editOpen && (
              <ProjectFormDialog project={project} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); load(); }} />
            )}
          </Dialog>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Type</p><p className="text-lg font-semibold">{project.project_type || '—'}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Wings</p><p className="text-lg font-semibold">{(project.wings || []).length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total Floors</p><p className="text-lg font-semibold">{totalFloors}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Built-up Area</p><p className="text-lg font-semibold">{totalBuiltUpArea.toLocaleString()} m²</p></CardContent></Card>
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="wings">Wings & Floors</TabsTrigger>
          <TabsTrigger value="specs">Specifications ({specs.length})</TabsTrigger>
          <TabsTrigger value="rates">Rate Analyses ({rateAnalyses.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 text-sm">
              <div><span className="text-muted-foreground">Area Category: </span>{project.area_category || '—'}</div>
              <div><span className="text-muted-foreground">Description: </span>{project.description || '—'}</div>
              <div><span className="text-muted-foreground">Created: </span>{new Date(project.created_at).toLocaleString()}</div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="wings">
          <Card>
            <CardContent className="p-4">
              <FloorStackDiagram wings={project.wings} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="specs">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {specs.map((s) => (
              <Card key={s.id}>
                <CardContent className="flex flex-col gap-2 p-4">
                  <div className="flex items-center gap-2">
                    <Badge variant={SPEC_STATUS_VARIANT[s.status] || 'secondary'}>{s.type}</Badge>
                    <Badge variant="outline">v{s.version}</Badge>
                    <Badge variant={s.status === 'error' ? 'destructive' : 'outline'}>{s.status}</Badge>
                  </div>
                  <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap text-xs text-muted-foreground">{s.content}</pre>
                </CardContent>
              </Card>
            ))}
            {specs.length === 0 && <p className="text-sm text-muted-foreground">No specifications generated for this project yet.</p>}
          </div>
        </TabsContent>

        <TabsContent value="rates">
          <div className="flex flex-col gap-4">
            {rateAnalyses.map((ra) => (
              <Card key={ra.id}>
                <CardContent className="flex flex-col gap-2 p-4">
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span>Floor: {ra.floor_number}</span>
                    <span>Computed: {new Date(ra.computed_at).toLocaleString()}</span>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr><th className="py-1">SOR Item</th><th className="py-1">Qty</th><th className="py-1">Unit Rate</th><th className="py-1">Amount</th></tr>
                    </thead>
                    <tbody>
                      {ra.items.map((it) => (
                        <tr key={it.id} className="border-t border-border/60">
                          <td className="py-1">{it.sor_item_id}</td>
                          <td className="py-1">{it.quantity}</td>
                          <td className="py-1">₹{it.computed_unit_rate}</td>
                          <td className="py-1">₹{it.computed_amount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            ))}
            {rateAnalyses.length === 0 && <p className="text-sm text-muted-foreground">No rate analyses for this project yet.</p>}
          </div>
        </TabsContent>
      </Tabs>

      {historyOpen && <ProjectHistoryDialog project={project} onClose={() => setHistoryOpen(false)} />}
    </div>
  );
}
