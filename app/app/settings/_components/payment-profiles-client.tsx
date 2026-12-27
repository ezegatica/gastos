'use client';

import { ExternalLink, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  createPaymentProfileAction,
  deletePaymentProfileAction,
  setDefaultPaymentProfileAction,
  updatePaymentProfileAction
} from '@/app/app/settings/actions';
import { CopyButton } from '@/components/copy-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
import type { SerializedPaymentProfile } from '@/lib/types';
import { cn } from '@/lib/utils';

const QUICK_EMOJIS = ['💳', '🏦', '💸', '💵', '🌍', '🧾', '📱', '✨'];

export function PaymentProfilesClient({
  initialProfiles,
  accountCenterUrl
}: {
  initialProfiles: SerializedPaymentProfile[];
  accountCenterUrl: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SerializedPaymentProfile | null>(null);
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('💳');
  const [details, setDetails] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setEmoji('💳');
    setDetails('');
    setIsDefault(initialProfiles.length === 0);
    setDialogOpen(true);
  };

  const openEdit = (profile: SerializedPaymentProfile) => {
    setEditing(profile);
    setTitle(profile.title);
    setEmoji(profile.emoji);
    setDetails(profile.details);
    setIsDefault(profile.isDefault);
    setDialogOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !details.trim()) {
      toast.error('Completá título y datos');
      return;
    }

    startTransition(async () => {
      const res = editing
        ? await updatePaymentProfileAction(editing.id, {
            title: title.trim(),
            emoji: emoji.trim() || '💳',
            details: details.trim(),
            isDefault
          })
        : await createPaymentProfileAction({
            title: title.trim(),
            emoji: emoji.trim() || '💳',
            details: details.trim(),
            isDefault
          });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(editing ? 'Perfil actualizado' : 'Perfil creado');
      setDialogOpen(false);
      router.refresh();
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => {
      const res = await deletePaymentProfileAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Perfil eliminado');
      router.refresh();
    });
  };

  const handleSetDefault = (id: string) => {
    startTransition(async () => {
      const res = await setDefaultPaymentProfileAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Perfil predeterminado actualizado');
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          Perfiles de cobro
        </h1>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={accountCenterUrl} target="_blank" rel="noreferrer">
              Cuenta
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nuevo perfil
          </Button>
        </div>
      </div>

      {initialProfiles.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-medium">Sin perfiles guardados</p>
          <Button className="mt-4" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Agregar perfil
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {initialProfiles.map((profile) => (
            <Card key={profile.id} className="flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-lg leading-none" aria-hidden="true">
                    {profile.emoji}
                  </span>
                  <h2 className="truncate text-sm font-semibold">
                    {profile.title}
                  </h2>
                  {profile.isDefault && (
                    <Badge variant="default" className="shrink-0">
                      Por defecto
                    </Badge>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <CopyButton
                    value={profile.details}
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    toastMessage="Datos copiados"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => openEdit(profile)}
                    aria-label="Editar perfil"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-negative"
                    onClick={() => handleDelete(profile.id)}
                    disabled={isPending}
                    aria-label="Eliminar perfil"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <pre className="whitespace-pre-wrap break-words rounded-lg bg-secondary/70 p-2.5 font-sans text-xs leading-relaxed text-foreground">
                {profile.details}
              </pre>

              {!profile.isDefault && (
                <div className="mt-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleSetDefault(profile.id)}
                    disabled={isPending}
                  >
                    <Star className="h-3.5 w-3.5" />
                    Aplicar en todos los viajes
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? 'Editar perfil' : 'Nuevo perfil de cobro'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-[72px_1fr] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pp-emoji">Emoji</Label>
                <Input
                  id="pp-emoji"
                  value={emoji}
                  onChange={(e) => setEmoji(e.target.value)}
                  className="text-center text-lg"
                  maxLength={8}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pp-title">Título</Label>
                <Input
                  id="pp-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Alias ARS"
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
              <Label htmlFor="pp-details">Datos de cobro</Label>
              <Textarea
                id="pp-details"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={5}
                maxLength={1000}
                placeholder="Texto libre: alias, cuenta, enlace o notas"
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
              Predeterminado en todos mis viajes
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Guardando...' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
