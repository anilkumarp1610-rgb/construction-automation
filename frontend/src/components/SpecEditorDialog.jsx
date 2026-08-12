import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import MarkdownPreview from '@/components/MarkdownPreview';
import { api } from '@/api/client';
import { useToast } from '@/context/ToastContext';

export default function SpecEditorDialog({ spec, onClose, onSaved }) {
  const toast = useToast();
  const [content, setContent] = useState(spec?.content || '');
  const [saving, setSaving] = useState(false);

  const sourceRefs = spec?.source_refs ? JSON.parse(spec.source_refs) : [];

  async function handleSave() {
    setSaving(true);
    try {
      await api.specifications.update(spec.id, { content });
      toast('Specification saved');
      onSaved();
    } catch (err) {
      toast(err.message, { variant: 'error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={!!spec} onOpenChange={(v) => !v && onClose()}>
      {spec && (
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Edit Specification <Badge variant="outline">{spec.type}</Badge> <Badge variant="outline">v{spec.version}</Badge>
            </DialogTitle>
            <DialogDescription>Edit the markdown on the left; the rendered preview updates on the right. Saving bumps the version.</DialogDescription>
          </DialogHeader>

          {sourceRefs.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-secondary/30 p-2 text-xs">
              <span className="font-medium text-muted-foreground">Sources:</span>
              {sourceRefs.map((ref, i) => (
                <Badge key={i} variant="outline">
                  {ref.item_no}{ref.additional_spec_ref ? ` · ${ref.additional_spec_ref}` : ''}
                </Badge>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="h-96 font-mono text-xs"
            />
            <div className="h-96 overflow-y-auto rounded-md border border-border p-3">
              <MarkdownPreview content={content} />
            </div>
          </div>

          <Button onClick={handleSave} disabled={saving} className="mt-3 w-fit">
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </DialogContent>
      )}
    </Dialog>
  );
}
