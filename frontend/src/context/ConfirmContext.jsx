import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null); // { title, description, confirmLabel, variant }
  const resolver = useRef(null);

  const confirm = useCallback((description, options = {}) => {
    setState({
      title: options.title || 'Are you sure?',
      description,
      confirmLabel: options.confirmLabel || 'Confirm',
      variant: options.variant || 'default'
    });
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function handleClose(result) {
    setState(null);
    resolver.current?.(result);
    resolver.current = null;
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog open={!!state} onOpenChange={(v) => !v && handleClose(false)}>
        {state && (
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>{state.title}</DialogTitle>
              <DialogDescription>{state.description}</DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => handleClose(false)}>Cancel</Button>
              <Button variant={state.variant === 'destructive' ? 'destructive' : 'default'} onClick={() => handleClose(true)}>
                {state.confirmLabel}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider');
  return ctx;
}
