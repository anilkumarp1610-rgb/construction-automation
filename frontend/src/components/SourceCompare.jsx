import { useMemo, useState } from 'react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';

// Compares SOR items between two SORSources by item_no: added/removed/rate-changed.
export default function SourceCompare({ sources, sorItems }) {
  const [leftId, setLeftId] = useState('');
  const [rightId, setRightId] = useState('');

  const diff = useMemo(() => {
    if (!leftId || !rightId) return null;
    const left = sorItems.filter((i) => String(i.source_id) === leftId);
    const right = sorItems.filter((i) => String(i.source_id) === rightId);
    const rightByItem = new Map(right.map((i) => [i.item_no, i]));
    const leftByItem = new Map(left.map((i) => [i.item_no, i]));

    const onlyInLeft = left.filter((i) => !rightByItem.has(i.item_no));
    const onlyInRight = right.filter((i) => !leftByItem.has(i.item_no));
    const changed = left
      .filter((i) => rightByItem.has(i.item_no))
      .map((i) => ({ item: i, other: rightByItem.get(i.item_no) }))
      .filter(({ item, other }) => Number(item.completed_rate) !== Number(other.completed_rate));

    return { onlyInLeft, onlyInRight, changed };
  }, [leftId, rightId, sorItems]);

  if (sources.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">
        Only one SOR source is currently loaded ({sources[0]?.name || 'none'}). Add a second source (e.g. a future SSR edition or a
        different authority's SOR) to compare item rates between them.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground">Source A</label>
          <Select value={leftId} onValueChange={setLeftId}>
            <SelectTrigger><SelectValue placeholder="Select source" /></SelectTrigger>
            <SelectContent>{sources.map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground">Source B</label>
          <Select value={rightId} onValueChange={setRightId}>
            <SelectTrigger><SelectValue placeholder="Select source" /></SelectTrigger>
            <SelectContent>{sources.map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {diff && (
        <div className="flex flex-col gap-4">
          <div>
            <h4 className="mb-1 text-sm font-medium">Rate changes ({diff.changed.length})</h4>
            {diff.changed.length === 0 ? (
              <p className="text-xs text-muted-foreground">No matching items with different completed rates.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-left text-muted-foreground">
                  <tr><th className="py-1">Item No</th><th className="py-1">Description</th><th className="py-1">A Rate</th><th className="py-1">B Rate</th></tr>
                </thead>
                <tbody>
                  {diff.changed.map(({ item, other }) => (
                    <tr key={item.item_no} className="border-t border-border/60">
                      <td className="py-1">{item.item_no}</td>
                      <td className="max-w-xs truncate py-1">{item.description}</td>
                      <td className="py-1">₹{item.completed_rate}</td>
                      <td className="py-1">₹{other.completed_rate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <h4 className="mb-1 text-sm font-medium">Only in Source A ({diff.onlyInLeft.length})</h4>
              <div className="flex flex-wrap gap-1">
                {diff.onlyInLeft.map((i) => <Badge key={i.id} variant="outline">{i.item_no}</Badge>)}
              </div>
            </div>
            <div>
              <h4 className="mb-1 text-sm font-medium">Only in Source B ({diff.onlyInRight.length})</h4>
              <div className="flex flex-wrap gap-1">
                {diff.onlyInRight.map((i) => <Badge key={i.id} variant="outline">{i.item_no}</Badge>)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
