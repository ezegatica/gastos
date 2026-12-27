'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

export function SheetContent({
  className,
  side = 'left',
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  side?: 'left' | 'right' | 'bottom';
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60" />
      <DialogPrimitive.Content
        className={cn(
          'fixed z-50 flex flex-col border-border bg-card shadow-lg',
          side === 'left' && 'inset-y-0 left-0 w-72 max-w-[85vw] border-r',
          side === 'right' && 'inset-y-0 right-0 w-72 max-w-[85vw] border-l',
          side === 'bottom' &&
            'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl border-t safe-pb',
          className
        )}
        {...props}
      >
        {side === 'bottom' && (
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border" />
        )}
        {children}
        <DialogPrimitive.Close
          className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          aria-label="Cerrar"
        >
          <X className="h-4 w-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
