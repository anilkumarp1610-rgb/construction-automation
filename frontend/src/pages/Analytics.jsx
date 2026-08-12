import { Card, CardContent } from '@/components/ui/card';

export default function Analytics() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-primary">ANALYTICS & REPORTING</h1>
        <p className="text-sm text-muted-foreground">Advanced project insights and forecasting — Module 3</p>
      </div>
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          Risk scoring, cost-forecast-vs-actual, and delay analytics depend on historical Rate Analysis and
          Specification data accumulating across projects. This module is scoped after Module 1 (Specification
          Drafting) and Module 2 (Rate Analysis) per the phased plan in <code className="text-primary">Development_Plan.md</code>.
        </CardContent>
      </Card>
    </div>
  );
}
