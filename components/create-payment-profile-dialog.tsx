'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { createPaymentProfileAction } from '@/app/app/settings/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const QUICK_EMOJIS = ['💳', '🏦', '💸', '💵', '🌍', '🧾', '📱', '✨'];

export function CreatePaymentProfileDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('💳');
  const [details, setDetails] = useState('');
  const [isDefault, setIsDefault] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !details.trim()) {
      toast.error('Completá el título y los datos de cobro');
      return;
    }

    startTransition(async () => {
      const res = await createPaymentProfileAction({
        title: title.trim(),
        emoji: emoji.trim() || '💳',
        details: details.trim(),
        isDefault
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Perfil de cobro guardado');
      setTitle('');
      setEmoji('💳');
      setDetails('');
      setIsDefault(true);
      onOpenChange(false);
      onCreated?.();
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nuevo perfil de cobro</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-[72px_1fr] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="quick-pp-emoji">Emoji</Label>
              <Input
                id="quick-pp-emoji"
                value={emoji}
                onChange={(e) => setEmoji(e.target.value)}
                className="text-center text-lg"
                maxLength={8}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-pp-title">Título</Label>
              <Input
                id="quick-pp-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Cuenta pesos"
                maxLength={60}
                required
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmoji(em)}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-md border text-base transition-colors',
                  emoji === em
                    ? 'border-primary bg-accent'
                    : 'border-border bg-card hover:bg-secondary'
                )}
              >
                {em}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quick-pp-details">Datos de cobro</Label>
            <Textarea
              id="quick-pp-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Alias, CBU, CVU o cómo preferís cobrar"
              required
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="rounded border-input text-primary focus:ring-ring"
            />
            Aplicar como predeterminado en todos mis viajes
          </label>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Ahora no
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Guardando...' : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
