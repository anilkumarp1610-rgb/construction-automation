import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';

const COLORS = { base: '#0ea5b7', floorLift: '#f59e0b', areaPremium: '#8b5cf6', transport: '#ef4444' };

// Per-item composition of the computed unit rate, matching the engine's math exactly:
// completed = base * (1 + floorLift%) * (1 + areaPremium%) + transport
export default function RateBreakdownChart({ items, itemLabels }) {
  const data = items.map((it) => {
    const base = Number(it.base_rate) || 0;
    const lifted = base * (1 + Number(it.floor_lift_pct) / 100);
    const withPremium = lifted * (1 + Number(it.area_premium_pct) / 100);
    return {
      name: itemLabels[it.sor_item_id] || `Item ${it.sor_item_id}`,
      base: Math.round(base * 100) / 100,
      floorLift: Math.round((lifted - base) * 100) / 100,
      areaPremium: Math.round((withPremium - lifted) * 100) / 100,
      transport: Number(it.transport_charge) || 0
    };
  });

  if (data.length === 0) return null;

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 24, right: 16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11 }} />
          <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="base" stackId="a" fill={COLORS.base} name="Base rate" />
          <Bar dataKey="floorLift" stackId="a" fill={COLORS.floorLift} name="Floor-lift" />
          <Bar dataKey="areaPremium" stackId="a" fill={COLORS.areaPremium} name="Area premium" />
          <Bar dataKey="transport" stackId="a" fill={COLORS.transport} name="Transport" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
