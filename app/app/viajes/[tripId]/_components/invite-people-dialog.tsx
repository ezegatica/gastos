'use client';

import { Link2, Mail, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  createGhostMemberAction,
  createInviteLinkAction,
  inviteByEmailAction
} from '@/app/app/viajes/[tripId]/actions';
import { CopyButton } from '@/components/copy-button';
import { Badge } from '@/components/ui/badge';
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
import { MAX_TRIP_MEMBERS } from '@/lib/constants';
import type { TripDetailDTO } from '@/lib/types';

export function InvitePeopleDialog({
  open,
  onOpenChange,
  trip
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: TripDetailDTO;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [ghostName, setGhostName] = useState('');

  const atLimit = trip.members.length >= MAX_TRIP_MEMBERS;
  const activeLink = trip.inviteLinks.find(
    (l) => l.isActive && (!l.expiresAt || new Date(l.expiresAt) > new Date())
  );
  const activeLinkUrl =
    activeLink && typeof window !== 'undefined'
      ? `${window.location.origin}/unirse/${activeLink.token}`
      : activeLink
        ? `/unirse/${activeLink.token}`
        : null;

  const handleInviteEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) return;

    startTransition(async () => {
      const res = await inviteByEmailAction(trip.id, {
        email: cleanEmail,
        displayName: inviteName.trim() || undefined
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data.emailSent) {
        toast.success('Invitación enviada por mail');
      } else {
        toast.warning('Invitación creada, pero falló el envío del mail');
      }
      setEmail('');
      setInviteName('');
      router.refresh();
    });
  };

  const handleCreateAndCopyLink = () => {
    startTransition(async () => {
      const res = await createInviteLinkAction(trip.id, {});
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const url = `${window.location.origin}/unirse/${res.data.token}`;
      try {
        await navigator.clipboard.writeText(url);
        toast.success('Link de invitación copiado');
      } catch {
        toast.success('Link de invitación creado');
      }
      router.refresh();
    });
  };

  const handleAddGhost = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = ghostName.trim();
    if (!cleanName) return;

    startTransition(async () => {
      const res = await createGhostMemberAction(trip.id, {
        displayName: cleanName
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Participante agregado');
      setGhostName('');
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Invitar al viaje</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Email invite */}
          <form onSubmit={handleInviteEmail} className="space-y-2">
            <Label htmlFor="quick-invite-email" className="flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-muted-foreground" />
              Por email
            </Label>
            <div className="space-y-2">
              <Input
                id="quick-invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="amigo@ejemplo.com"
                disabled={isPending || atLimit}
                required
              />
              <div className="flex gap-2">
                <Input
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Nombre (opcional)"
                  maxLength={80}
                  disabled={isPending || atLimit}
                />
                <Button
                  type="submit"
                  disabled={isPending || atLimit || !email.trim()}
                >
                  Enviar
                </Button>
              </div>
            </div>
          </form>

          {/* Shareable link */}
          <div className="space-y-2 border-t border-border pt-4">
            <Label className="flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
              Link compartido
            </Label>
            {activeLinkUrl ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-xs tabular-nums text-muted-foreground">
                  {activeLinkUrl}
                </span>
                <CopyButton
                  value={activeLinkUrl}
                  label="Copiar link"
                  variant="outline"
                  size="sm"
                />
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start"
                onClick={handleCreateAndCopyLink}
                disabled={isPending}
              >
                <Link2 className="h-4 w-4" />
                Crear y copiar link
              </Button>
            )}
          </div>

          {/* Ghost participant */}
          <form
            onSubmit={handleAddGhost}
            className="space-y-2 border-t border-border pt-4"
          >
            <Label htmlFor="quick-ghost-name" className="flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
              Sin cuenta
            </Label>
            <div className="flex gap-2">
              <Input
                id="quick-ghost-name"
                value={ghostName}
                onChange={(e) => setGhostName(e.target.value)}
                placeholder="Nombre"
                maxLength={80}
                disabled={isPending || atLimit}
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={isPending || atLimit || !ghostName.trim()}
              >
                Agregar
              </Button>
            </div>
          </form>

          {/* Current members summary */}
          <div className="space-y-2 border-t border-border pt-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Participantes</span>
              <span className="tabular-nums">
                {trip.members.length}/{MAX_TRIP_MEMBERS}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {trip.members.map((m) => (
                <Badge
                  key={m.id}
                  variant={m.status === 'ACTIVE' ? 'default' : 'outline'}
                >
                  {m.displayName}
                </Badge>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Listo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
