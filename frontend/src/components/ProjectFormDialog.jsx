import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { api } from '@/api/client';
import { PROJECT_TYPES } from '@/lib/constants';

function floorLabel(i) {
  return i === 0 ? 'Ground' : `Floor ${i}`;
}

function emptyWing() {
  return { wing_name: '', floors: [{ floor_number: 0, floor_label: 'Ground', built_up_area_sqm: '' }] };
}

function toEditableWings(wings) {
  return (wings || []).map((w) => ({
    id: w.id,
    wing_name: w.wing_name,
    floors: [...w.floors]
      .sort((a, b) => a.floor_number - b.floor_number)
      .map((f) => ({ id: f.id, floor_number: f.floor_number, floor_label: f.floor_label, built_up_area_sqm: f.built_up_area_sqm ?? '' }))
  }));
}

function emptyForm() {
  return { name: '', location: '', project_type: 'Residential', area_category: '', description: '', is_active: true };
}

// Shared by "New Project" and "Edit Project" — edit mode is detected by presence of `project`.
export default function ProjectFormDialog({ project, onClose, onSaved }) {
  const [form, setForm] = useState(emptyForm());
  const [wings, setWings] = useState([emptyWing()]);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(!!project);

  useEffect(() => {
    if (!project) {
      setForm(emptyForm());
      setWings([emptyWing()]);
      setLoading(false);
      return;
    }
    setLoading(true);
    api.projects.get(project.id).then((full) => {
      setForm({
        name: full.name,
        location: full.location || '',
        project_type: full.project_type || 'Residential',
        area_category: full.area_category || '',
        description: full.description || '',
        is_active: full.is_active
      });
      setWings(full.wings && full.wings.length > 0 ? toEditableWings(full.wings) : [emptyWing()]);
      setLoading(false);
    }).catch((err) => { setError(err.message); setLoading(false); });
  }, [project]);

  function updateWing(index, patch) {
    setWings((prev) => prev.map((w, i) => (i === index ? { ...w, ...patch } : w)));
  }

  // Adds/removes floors from the tail, preserving existing floor ids/labels/areas for the rest.
  function setWingFloorCount(index, count) {
    const n = Math.max(1, Number(count) || 1);
    setWings((prev) =>
      prev.map((w, i) => {
        if (i !== index) return w;
        const floors = [...w.floors];
        if (n > floors.length) {
          for (let f = floors.length; f < n; f++) {
            floors.push({ floor_number: f, floor_label: floorLabel(f), built_up_area_sqm: '' });
          }
        } else if (n < floors.length) {
          floors.length = n;
        }
        return { ...w, floors };
      })
    );
  }

  function updateFloor(wingIndex, floorIndex, patch) {
    setWings((prev) =>
      prev.map((w, i) =>
        i === wingIndex ? { ...w, floors: w.floors.map((f, fi) => (fi === floorIndex ? { ...f, ...patch } : f)) } : w
      )
    );
  }

  function addWing() {
    setWings((prev) => [...prev, emptyWing()]);
  }

  function removeWing(index) {
    setWings((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...form,
        area_category: form.area_category || null,
        wings: wings
          .filter((w) => w.wing_name.trim())
          .map((w) => ({
            ...(w.id ? { id: w.id } : {}),
            wing_name: w.wing_name,
            floors: w.floors.map((f) => ({
              ...(f.id ? { id: f.id } : {}),
              floor_number: f.floor_number,
              floor_label: f.floor_label,
              built_up_area_sqm: f.built_up_area_sqm ? Number(f.built_up_area_sqm) : null
            }))
          }))
      };
      if (project) {
        await api.projects.update(project.id, payload);
      } else {
        await api.projects.create(payload);
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{project ? 'Edit Project' : 'Create New Project'}</DialogTitle>
        <DialogDescription>{project ? 'Update project details, wings and floors' : 'Add a new construction project to your portfolio'}</DialogDescription>
      </DialogHeader>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Project Name</Label>
            <Input id="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="High-Rise Residential Complex" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="location">Location</Label>
              <Input id="location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Mumbai, Maharashtra" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Project Type</Label>
              <Select value={form.project_type} onValueChange={(v) => setForm({ ...form, project_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PROJECT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
            <div className="flex flex-col">
              <Label htmlFor="is_active">{form.is_active ? 'Active' : 'Inactive'}</Label>
              <span className="text-xs text-muted-foreground">Toggle off to mark this project inactive without deleting it.</span>
            </div>
            <Switch id="is_active" checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="area_category">Area Category (SSR rate premium, optional)</Label>
            <Input id="area_category" value={form.area_category} onChange={(e) => setForm({ ...form, area_category: e.target.value })} placeholder="e.g. Corporation Area" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Brief description of the project..." />
          </div>

          <div className="flex flex-col gap-3 rounded-md border border-border p-3">
            <div className="flex items-center justify-between">
              <Label>Wings / Towers</Label>
              <Button type="button" variant="outline" size="sm" onClick={addWing}>
                <Plus className="h-3.5 w-3.5" /> Add Wing
              </Button>
            </div>
            {wings.map((wing, wi) => (
              <div key={wing.id ?? wi} className="flex flex-col gap-2 rounded-md bg-secondary/30 p-3">
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Wing name (e.g. Wing A)"
                    value={wing.wing_name}
                    onChange={(e) => updateWing(wi, { wing_name: e.target.value })}
                  />
                  <Input
                    type="number"
                    min="1"
                    className="w-28"
                    value={wing.floors.length}
                    onChange={(e) => setWingFloorCount(wi, e.target.value)}
                    title="Number of floors"
                  />
                  {wings.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeWing(wi)}>
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="flex flex-col gap-1 pl-1 text-xs text-muted-foreground">
                  {wing.floors.map((f, fi) => (
                    <div key={f.id ?? fi} className="grid grid-cols-[80px_1fr_120px] items-center gap-2">
                      <span>{f.floor_label}</span>
                      <span className="text-muted-foreground/70">Built-up area (sqm)</span>
                      <Input
                        type="number"
                        className="h-7 text-xs"
                        value={f.built_up_area_sqm}
                        onChange={(e) => updateFloor(wi, fi, { built_up_area_sqm: e.target.value })}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Saving…' : project ? 'Save Changes' : 'Create Project'}
          </Button>
        </form>
      )}
    </DialogContent>
  );
}
