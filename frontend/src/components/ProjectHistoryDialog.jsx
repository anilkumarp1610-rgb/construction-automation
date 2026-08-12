import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { api } from '@/api/client';

const ACTION_VARIANT = { created: 'default', updated: 'outline', deleted: 'destructive', restored: 'default' };

function diffFields(oldValues, newValues) {
  if (!oldValues || !newValues) return [];
  const keys = new Set([...Object.keys(oldValues), ...Object.keys(newValues)]);
  const skip = new Set(['id', 'created_at', 'status']);
  const changes = [];
  for (const key of keys) {
    if (skip.has(key)) continue;
    const before = oldValues[key];
    const after = newValues[key];
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      changes.push({ key, before, after });
    }
  }
  return changes;
}

export default function ProjectHistoryDialog({ project, onClose }) {
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!project) return;
    api.projects.history(project.id).then(setEntries).catch((err) => setError(err.message));
  }, [project]);

  return (
    <Dialog open={!!project} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>History — {project?.name}</DialogTitle>
          <DialogDescription>Every create, update, delete and restore, with who made the change and when.</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-col gap-3">
          {entries.map((entry) => {
            const oldValues = entry.old_values ? JSON.parse(entry.old_values) : null;
            const newValues = entry.new_values ? JSON.parse(entry.new_values) : null;
            const changes = diffFields(oldValues, newValues);
            return (
              <div key={entry.id} className="rounded-md border border-border p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant={ACTION_VARIANT[entry.action] || 'outline'}>{entry.action}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {entry.changed_by_name || (entry.changed_by ? `user #${entry.changed_by}` : 'unknown')}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">{new Date(entry.changed_at).toLocaleString()}</span>
                </div>
                {changes.length > 0 && (
                  <table className="mt-2 w-full text-xs">
                    <tbody>
                      {changes.map((c) => (
                        <tr key={c.key} className="border-t border-border/60">
                          <td className="py-1 pr-2 font-medium text-muted-foreground">{c.key}</td>
                          <td className="py-1 pr-2 text-destructive line-through">{String(c.before ?? '—')}</td>
                          <td className="py-1 text-primary">{String(c.after ?? '—')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {entry.action === 'created' && (
                  <p className="mt-2 text-xs text-muted-foreground">Project created.</p>
                )}
              </div>
            );
          })}
          {entries.length === 0 && !error && (
            <p className="text-sm text-muted-foreground">No history yet.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
