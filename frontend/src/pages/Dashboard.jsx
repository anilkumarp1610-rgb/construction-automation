import { useEffect, useMemo, useState } from 'react';
import { FolderKanban, FileText, Calculator, IndianRupee } from 'lucide-react';
import { PieChart, Pie, Cell, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { api } from '@/api/client';

const STATUS_COLORS = { active: '#10b981', inactive: '#ef4444', deleted: '#6b7280' };
const PALETTE = ['#0ea5b7', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#3b82f6'];

function ChartCard({ title, children }) {
  return (
    <Card>
      <CardHeader className="pb-0"><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className="h-64 pt-2">{children}</CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const [projects, setProjects] = useState([]);
  const [specs, setSpecs] = useState([]);
  const [rateAnalyses, setRateAnalyses] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.projects.list()
      .then(async (projectList) => {
        if (cancelled) return;
        setProjects(projectList);
        const results = await Promise.all(
          projectList.map((p) =>
            Promise.all([
              api.specifications.list(p.id).catch(() => []),
              api.rateAnalysis.list(p.id).catch(() => [])
            ])
          )
        );
        if (cancelled) return;
        setSpecs(results.flatMap(([s]) => s));
        setRateAnalyses(results.flatMap(([, r]) => r));
      })
      .catch((err) => setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, []);

  const totalEstimatedCost = useMemo(
    () => rateAnalyses.reduce((sum, ra) => sum + ra.items.reduce((s, it) => s + Number(it.computed_amount || 0), 0), 0),
    [rateAnalyses]
  );

  const statusData = useMemo(() => {
    const counts = { active: 0, inactive: 0, deleted: 0 };
    for (const p of projects) counts[p.status] = (counts[p.status] || 0) + 1;
    return Object.entries(counts).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value }));
  }, [projects]);

  const typeData = useMemo(() => {
    const counts = {};
    for (const p of projects) {
      const key = p.project_type || 'Unspecified';
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [projects]);

  const specTypeData = useMemo(() => {
    const counts = { concise: 0, semi_detailed: 0, detailed: 0 };
    for (const s of specs) counts[s.type] = (counts[s.type] || 0) + 1;
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [specs]);

  const costOverTimeData = useMemo(() => {
    const byDate = {};
    for (const ra of rateAnalyses) {
      const date = new Date(ra.computed_at).toLocaleDateString();
      const amount = ra.items.reduce((s, it) => s + Number(it.computed_amount || 0), 0);
      byDate[date] = (byDate[date] || 0) + amount;
    }
    return Object.entries(byDate)
      .map(([date, amount]) => ({ date, amount: Math.round(amount) }))
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [rateAnalyses]);

  const stats = [
    { label: 'Total Projects', value: projects.length, icon: FolderKanban },
    { label: 'Specifications', value: specs.length, icon: FileText },
    { label: 'Rate Analyses', value: rateAnalyses.length, icon: Calculator },
    { label: 'Estimated Cost', value: `₹${totalEstimatedCost.toLocaleString()}`, icon: IndianRupee }
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-primary">DASHBOARD OVERVIEW</h1>
        <p className="text-sm text-muted-foreground">Welcome back. Here's your project summary.</p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          Could not reach the API: {error}. Confirm the backend is running and the database is created.
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-0">
              <CardTitle>{label}</CardTitle>
              <Icon className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {!loading && projects.length === 0 && (
        <p className="text-sm text-muted-foreground">Create a project to start seeing charts here.</p>
      )}

      {projects.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard title="Projects by Status">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                  {statusData.map((d) => <Cell key={d.name} fill={STATUS_COLORS[d.name]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Projects by Type">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={typeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', fontSize: 12 }} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {typeData.map((d, i) => <Cell key={d.name} fill={PALETTE[i % PALETTE.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Specifications by Type">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={specTypeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', fontSize: 12 }} />
                <Bar dataKey="count" fill="#0ea5b7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Computed Rate-Analysis Value Over Time">
            {costOverTimeData.length === 0 ? (
              <p className="pt-8 text-center text-sm text-muted-foreground">No rate analyses computed yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={costOverTimeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', fontSize: 12 }} formatter={(v) => `₹${v.toLocaleString()}`} />
                  <Line type="monotone" dataKey="amount" stroke="#0ea5b7" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>
      )}
    </div>
  );
}
