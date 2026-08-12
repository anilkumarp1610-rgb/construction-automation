import { useEffect, useMemo, useState } from 'react';
import { Calculator, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import ExportButton from '@/components/ExportButton';
import RateBreakdownChart from '@/components/RateBreakdownChart';
import { api } from '@/api/client';
import { useToast } from '@/context/ToastContext';

const BOQ_EXPORT_COLUMNS = [
  { key: 'item_no', label: 'Item No' },
  { key: 'description', label: 'Description' },
  { key: 'unit', label: 'Unit' },
  { key: 'quantity', label: 'Quantity' },
  { key: 'base_rate', label: 'Base Rate' },
  { key: 'floor_lift_pct', label: 'Floor-Lift %' },
  { key: 'area_premium_pct', label: 'Area Premium %' },
  { key: 'transport_charge', label: 'Transport' },
  { key: 'computed_unit_rate', label: 'Unit Rate' },
  { key: 'computed_amount', label: 'Amount' }
];

export default function RateAnalysis() {
  const toast = useToast();
  const [projects, setProjects] = useState([]);
  const [sorItems, setSorItems] = useState([]);
  const [areaPremiums, setAreaPremiums] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [floorNumber, setFloorNumber] = useState('0');
  const [areaCategoryId, setAreaCategoryId] = useState('');
  const [distanceKm, setDistanceKm] = useState('');
  const [items, setItems] = useState([{ sor_item_id: '', quantity: '' }]);
  const [analyses, setAnalyses] = useState([]);
  const [error, setError] = useState(null);
  const [calculating, setCalculating] = useState(false);

  useEffect(() => {
    api.projects.list().then(setProjects).catch((err) => setError(err.message));
    api.reference.sor.list().then(setSorItems).catch((err) => setError(err.message));
    api.reference.areaPremiums.list().then(setAreaPremiums).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (projectId) api.rateAnalysis.list(projectId).then(setAnalyses).catch((err) => setError(err.message));
  }, [projectId]);

  const sorById = useMemo(() => Object.fromEntries(sorItems.map((s) => [s.id, s])), [sorItems]);
  const itemLabels = useMemo(() => Object.fromEntries(sorItems.map((s) => [s.id, s.item_no])), [sorItems]);

  function updateItem(i, patch) {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  }

  async function handleCalculate() {
    if (!projectId) { setError('Select a project first.'); return; }
    const validItems = items.filter((i) => i.sor_item_id && i.quantity);
    if (validItems.length === 0) { setError('Add at least one BOQ item with quantity.'); return; }
    setCalculating(true);
    setError(null);
    try {
      await api.rateAnalysis.calculate({
        project_id: Number(projectId),
        items: validItems.map((i) => ({ sor_item_id: Number(i.sor_item_id), quantity: Number(i.quantity) })),
        floor_number: Number(floorNumber) || 0,
        area_category_id: areaCategoryId ? Number(areaCategoryId) : null,
        distance_km: distanceKm ? Number(distanceKm) : null
      });
      toast('Rate analysis calculated');
      const updated = await api.rateAnalysis.list(projectId);
      setAnalyses(updated);
    } catch (err) {
      setError(err.message);
      toast(err.message, { variant: 'error' });
    } finally {
      setCalculating(false);
    }
  }

  function boqRowsFor(ra) {
    return ra.items.map((it) => {
      const sor = sorById[it.sor_item_id];
      return {
        ...it,
        item_no: sor?.item_no || it.sor_item_id,
        description: sor?.description || '',
        unit: sor?.unit || ''
      };
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-primary">RATE ANALYSIS</h1>
        <p className="text-sm text-muted-foreground">Automated BOQ rate calculations — labour, material, equipment, floor-lift & transport, SOR-based</p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label>Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
                <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Floor Number</Label>
              <Input type="number" value={floorNumber} onChange={(e) => setFloorNumber(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Area Category</Label>
              <Select value={areaCategoryId} onValueChange={setAreaCategoryId}>
                <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  {areaPremiums.filter((a) => a.is_active).map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.category_name} (+{a.percent_increase}%)</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Lead Distance (km)</Label>
              <Input type="number" value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label>BOQ Items</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setItems((prev) => [...prev, { sor_item_id: '', quantity: '' }])}>
                <Plus className="h-3.5 w-3.5" /> Add Item
              </Button>
            </div>
            {items.map((it, i) => (
              <div key={i} className="flex items-center gap-2">
                <Select value={it.sor_item_id} onValueChange={(v) => updateItem(i, { sor_item_id: v })}>
                  <SelectTrigger className="flex-1"><SelectValue placeholder="Select SOR item" /></SelectTrigger>
                  <SelectContent>
                    {sorItems.filter((s) => s.is_active).map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.item_no} — {s.description.slice(0, 40)}… ({s.unit})</SelectItem>)}
                  </SelectContent>
                </Select>
                <Input type="number" placeholder="Qty" className="w-28" value={it.quantity} onChange={(e) => updateItem(i, { quantity: e.target.value })} />
                {items.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>

          <Button onClick={handleCalculate} disabled={calculating} className="w-fit">
            <Calculator className="h-4 w-4" /> {calculating ? 'Calculating…' : 'Calculate Rates'}
          </Button>
        </CardContent>
      </Card>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      {analyses.map((ra) => (
        <Card key={ra.id}>
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span>Floor: {ra.floor_number}</span>
                <span>Distance: {ra.distance_km ?? '—'} km</span>
                <span>Computed: {new Date(ra.computed_at).toLocaleString()}</span>
              </div>
              <ExportButton rows={boqRowsFor(ra)} filename={`boq-project-${ra.project_id}-${ra.id}`} columns={BOQ_EXPORT_COLUMNS} sheetName="BOQ" />
            </div>

            <RateBreakdownChart items={ra.items} itemLabels={itemLabels} />

            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary/50 text-left text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">SOR Item</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="px-3 py-2">Base Rate</th>
                    <th className="px-3 py-2">Floor-Lift %</th>
                    <th className="px-3 py-2">Area Premium %</th>
                    <th className="px-3 py-2">Transport</th>
                    <th className="px-3 py-2">Unit Rate</th>
                    <th className="px-3 py-2">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {ra.items.map((it) => (
                    <tr key={it.id} className="border-t border-border">
                      <td className="px-3 py-2">{sorById[it.sor_item_id]?.item_no || it.sor_item_id}</td>
                      <td className="px-3 py-2">{it.quantity}</td>
                      <td className="px-3 py-2">₹{it.base_rate}</td>
                      <td className="px-3 py-2">{it.floor_lift_pct}%</td>
                      <td className="px-3 py-2">{it.area_premium_pct}%</td>
                      <td className="px-3 py-2">₹{it.transport_charge}</td>
                      <td className="px-3 py-2 font-medium">₹{it.computed_unit_rate}</td>
                      <td className="px-3 py-2 font-medium">₹{it.computed_amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ))}
      {projectId && analyses.length === 0 && (
        <p className="text-sm text-muted-foreground">No rate analyses yet — create BOQ items above to calculate.</p>
      )}
    </div>
  );
}
