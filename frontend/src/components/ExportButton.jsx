import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { exportToCsv, exportToXlsx } from '@/lib/exportData';

export default function ExportButton({ rows, filename, columns, sheetName }) {
  const [open, setOpen] = useState(false);

  if (!rows || rows.length === 0) return null;

  return (
    <div className="relative">
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
        <Download className="h-3.5 w-3.5" /> Export
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-20 mt-1 w-32 rounded-md border border-border bg-card p-1 shadow-md">
            <button
              className="block w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-secondary"
              onClick={() => { exportToCsv(rows, filename, columns); setOpen(false); }}
            >
              CSV
            </button>
            <button
              className="block w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-secondary"
              onClick={() => { exportToXlsx(rows, filename, sheetName, columns); setOpen(false); }}
            >
              Excel
            </button>
          </div>
        </>
      )}
    </div>
  );
}
