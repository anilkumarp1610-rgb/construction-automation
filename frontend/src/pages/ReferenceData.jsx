import { useEffect, useMemo, useState } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import ReferenceCrudTable from '@/components/ReferenceCrudTable';
import SourceCompare from '@/components/SourceCompare';
import SearchInput from '@/components/SearchInput';
import { api } from '@/api/client';

const SOURCE_FIELD = { key: 'source_id', label: 'Source', type: 'source', required: true };

const TABLES = [
  {
    key: 'sor',
    tab: 'SOR',
    title: 'Schedule of Rates',
    description: 'Chapter/item-level SOR entries — completed rate is all-in, labour rate is the labour-only component.',
    api: () => api.reference.sor,
    fields: [
      SOURCE_FIELD,
      { key: 'chapter', label: 'Chapter', type: 'text' },
      { key: 'item_no', label: 'Item No', type: 'text', required: true },
      { key: 'analysis_ref', label: 'Analysis Ref', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea', required: true },
      { key: 'additional_spec_ref', label: 'Spec Ref', type: 'text' },
      { key: 'unit', label: 'Unit', type: 'text' },
      { key: 'completed_rate', label: 'Completed Rate (₹)', type: 'number', step: '0.01' },
      { key: 'labour_rate', label: 'Labour Rate (₹)', type: 'number', step: '0.01' },
      { key: 'effective_year', label: 'Year', type: 'text' }
    ]
  },
  {
    key: 'materials',
    tab: 'Materials',
    title: 'Material Rates',
    description: 'Basic material rates (SSR p.8 §iii).',
    api: () => api.reference.materials,
    fields: [
      SOURCE_FIELD,
      { key: 'name', label: 'Material', type: 'text', required: true },
      { key: 'unit', label: 'Unit', type: 'text', required: true },
      { key: 'basic_rate', label: 'Basic Rate (₹)', type: 'number', step: '0.01', required: true },
      { key: 'excludes_gst', label: 'GST', type: 'checkbox', checkboxLabel: 'Excludes GST' },
      { key: 'effective_year', label: 'Year', type: 'text' }
    ]
  },
  {
    key: 'labour',
    tab: 'Labour',
    title: 'Labour Constants',
    description: 'Labour productivity and rate constants used by the rate engine.',
    api: () => api.reference.labour,
    fields: [
      SOURCE_FIELD,
      { key: 'category', label: 'Category', type: 'text', required: true },
      { key: 'unit_productivity', label: 'Unit Productivity', type: 'number', step: '0.0001' },
      { key: 'rate', label: 'Rate (₹)', type: 'number', step: '0.01', required: true }
    ]
  },
  {
    key: 'equipment',
    tab: 'Equipment',
    title: 'Equipment Constants',
    description: 'Equipment hourly rates and productivity constants used by the rate engine.',
    api: () => api.reference.equipment,
    fields: [
      SOURCE_FIELD,
      { key: 'name', label: 'Equipment', type: 'text', required: true },
      { key: 'hourly_rate', label: 'Hourly Rate (₹)', type: 'number', step: '0.01' },
      { key: 'productivity', label: 'Productivity', type: 'number', step: '0.0001' }
    ]
  },
  {
    key: 'floorLift',
    tab: 'Floor-Lift',
    title: 'Floor-Lift Rule',
    description: 'SSR p.11 §ii — rate increases 1% per floor above ground; deactivate to exclude a row from computation.',
    api: () => api.reference.floorLift,
    fields: [
      SOURCE_FIELD,
      { key: 'floor_number', label: 'Floor Number', type: 'number', required: true },
      { key: 'percent_increase', label: '% Increase', type: 'number', step: '0.01', required: true },
      { key: 'is_se_discretionary', label: 'SE Discretion', type: 'checkbox', checkboxLabel: 'SE Discretionary' }
    ]
  },
  {
    key: 'transportBands',
    tab: 'Transport',
    title: 'Transportation / Lead Charges',
    description: 'SSR p.11 §iii — distance-banded transport charges; the engine interpolates between points.',
    api: () => api.reference.transportBands,
    fields: [
      SOURCE_FIELD,
      { key: 'material_type', label: 'Material Type', type: 'text', required: true },
      { key: 'distance_km', label: 'Distance (km)', type: 'number', step: '0.01', required: true },
      { key: 'rate', label: 'Rate', type: 'number', step: '0.0001', required: true },
      { key: 'statement_ref', label: 'Statement', type: 'text' }
    ]
  },
  {
    key: 'areaPremiums',
    tab: 'Area',
    title: 'Area Category Premiums',
    description: 'SSR p.1 §A(ii) — percentage premium by area classification (Corporation, Municipal Council, etc.).',
    api: () => api.reference.areaPremiums,
    fields: [
      SOURCE_FIELD,
      { key: 'category_name', label: 'Category', type: 'text', required: true },
      { key: 'percent_increase', label: '% Increase', type: 'number', step: '0.01', required: true }
    ]
  }
];

function primaryFieldValue(row, fields) {
  const primary = fields.find((f) => ['name', 'item_no', 'category', 'category_name', 'material_type'].includes(f.key));
  return primary ? row[primary.key] : row.id;
}

export default function ReferenceData() {
  const [sources, setSources] = useState([]);
  const [data, setData] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [globalQuery, setGlobalQuery] = useState('');

  function loadTable(t) {
    return t.api().list().then((rows) => setData((prev) => ({ ...prev, [t.key]: rows })));
  }

  function loadAll() {
    setLoading(true);
    api.reference.sources().then(setSources).catch((err) => setError(err.message));
    Promise.all(TABLES.map((t) => loadTable(t)))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(loadAll, []);

  const globalMatches = useMemo(() => {
    if (!globalQuery.trim()) return [];
    const q = globalQuery.toLowerCase();
    const matches = [];
    for (const t of TABLES) {
      for (const row of data[t.key] || []) {
        const hit = t.fields.some((f) => f.key !== 'source_id' && String(row[f.key] ?? '').toLowerCase().includes(q));
        if (hit) matches.push({ table: t, row });
      }
    }
    return matches;
  }, [globalQuery, data]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">REFERENCE DATA</h1>
          <p className="text-sm text-muted-foreground">Manage SORs, material rates, and computation rules — sourced from SSR_2022-23</p>
        </div>
        <SearchInput value={globalQuery} onChange={setGlobalQuery} placeholder="Search across all reference data…" className="w-72" />
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
      )}

      {globalQuery.trim() && (
        <Card>
          <CardContent className="flex flex-col gap-2 p-4">
            <h3 className="text-sm font-semibold">{globalMatches.length} result{globalMatches.length === 1 ? '' : 's'} across all tables</h3>
            {globalMatches.slice(0, 30).map(({ table, row }) => (
              <div key={`${table.key}-${row.id}`} className="flex items-center gap-2 border-t border-border/60 py-1.5 text-sm">
                <Badge variant="outline">{table.tab}</Badge>
                <span>{String(primaryFieldValue(row, table.fields))}</span>
                <Badge variant={row.is_active ? 'success' : 'destructive'} className="ml-auto">{row.is_active ? 'active' : 'inactive'}</Badge>
              </div>
            ))}
            {globalMatches.length === 0 && <p className="text-sm text-muted-foreground">No matches.</p>}
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="sor">
        <TabsList>
          {TABLES.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>{t.tab} ({(data[t.key] || []).length})</TabsTrigger>
          ))}
          <TabsTrigger value="compare">Compare Sources</TabsTrigger>
        </TabsList>

        {TABLES.map((t) => (
          <TabsContent key={t.key} value={t.key}>
            <ReferenceCrudTable
              title={t.title}
              description={t.description}
              fields={t.fields}
              rows={data[t.key] || []}
              sources={sources}
              api={t.api()}
              onChanged={() => loadTable(t)}
              onError={setError}
              loading={loading}
            />
          </TabsContent>
        ))}

        <TabsContent value="compare">
          <SourceCompare sources={sources} sorItems={data.sor || []} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
