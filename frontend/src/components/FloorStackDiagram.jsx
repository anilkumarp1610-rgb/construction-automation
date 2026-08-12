// Simple stacked-floor elevation: each wing is a column, floors stack ground-up.
export default function FloorStackDiagram({ wings }) {
  if (!wings || wings.length === 0) {
    return <p className="text-sm text-muted-foreground">No wings configured.</p>;
  }

  return (
    <div className="flex flex-wrap gap-6 overflow-x-auto pb-2">
      {wings.map((wing) => {
        // Ascending order (ground first) — flex-col-reverse then stacks ground at the
        // bottom and higher floors upward, matching how a building actually looks.
        const floors = [...wing.floors].sort((a, b) => a.floor_number - b.floor_number);
        return (
          <div key={wing.id} className="flex flex-col items-center gap-1">
            <div className="flex flex-col-reverse gap-0.5">
              {floors.map((f) => (
                <div
                  key={f.id}
                  title={`${f.floor_label}${f.built_up_area_sqm ? ` — ${f.built_up_area_sqm} sqm` : ''}`}
                  className="flex h-8 w-32 items-center justify-between rounded-sm border border-primary/30 bg-primary/10 px-2 text-xs text-primary"
                >
                  <span className="truncate">{f.floor_label}</span>
                  {f.built_up_area_sqm && <span className="shrink-0 text-[10px] text-muted-foreground">{f.built_up_area_sqm}m²</span>}
                </div>
              ))}
            </div>
            <span className="mt-1 text-xs font-medium text-muted-foreground">{wing.wing_name}</span>
          </div>
        );
      })}
    </div>
  );
}
