import { cn } from '@/lib/utils';

export default function SegmentedControl({ options, value, onChange, className = '' }) {
  return (
    <div className={cn('inline-flex items-center gap-1 rounded-md bg-secondary/50 p-1', className)}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={cn(
            'rounded-sm px-3 py-1.5 text-sm font-medium transition-colors',
            value === opt.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
