'use client';

import { Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  acceptInvitationAction,
  declineInvitationAction
} from '@/app/invitar/[token]/actions';
import { ThemeToggle } from '@/components/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { MinimalInvitePreview } from '@/lib/trip-queries';
import type { SerializedPaymentProfile } from '@/lib/types';
import { formatDateShort } from '@/lib/utils';

const REASON_LABELS: Record<NonNullable<MinimalInvitePreview['reason']>, string> = {
  not_found: 'Invitación no encontrada',
  expired: 'Invitación vencida',
  revoked: 'Invitación revocada',
  accepted: 'Invitación ya aceptada',
  declined: 'Invitación rechazada',
  trip_closed: 'El viaje está cerrado',
  full: 'Cupo completo'
};

export function InviteAcceptClient({
  token,
  preview,
  userEmail,
  paymentProfiles
}: {
  token: string;
  preview: MinimalInvitePreview;
  userEmail: string | null;
  paymentProfiles: SerializedPaymentProfile[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const defaultProfile =
    paymentProfiles.find((p) => p.isDefault) ?? paymentProfiles[0] ?? null;
  const [profileId, setProfileId] = useState(defaultProfile?.id ?? '');
  const [customDetails, setCustomDetails] = useState('');

  const handleAccept = () => {
    startTransition(async () => {
      const res = await acceptInvitationAction(token, {
        paymentProfileId: profileId || null,
        customPaymentDetails: customDetails.trim() || null
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Te uniste al viaje');
      router.push(`/app/viajes/${res.data.tripId}`);
    });
  };

  const handleDecline = () => {
    startTransition(async () => {
      const res = await declineInvitationAction(token);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Invitación rechazada');
      router.push('/app');
    });
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="absolute right-4 top-4 safe-pt">
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-md space-y-5 p-6">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {preview.tripName}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {formatDateShort(preview.startDate)} – {formatDateShort(preview.endDate)}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3.5 w-3.5" />
              {preview.activeMemberCount}
            </span>
            <span>Invitó {preview.inviterName}</span>
          </div>
        </div>

        {!preview.valid ? (
          <div className="space-y-3">
            <Badge variant="secondary">
              {preview.reason ? REASON_LABELS[preview.reason] : 'Invitación no disponible'}
            </Badge>
            <Button asChild variant="outline" className="w-full">
              <Link href="/app">Ir a mis viajes</Link>
            </Button>
          </div>
        ) : !userEmail ? (
          <Button asChild size="lg" className="w-full">
            <Link
              href={`/api/auth/login?next=${encodeURIComponent(`/invitar/${token}`)}`}
            >
              Iniciar sesión para aceptar
            </Link>
          </Button>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Sesión activa: <span className="font-medium text-foreground">{userEmail}</span>
            </p>

            {paymentProfiles.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs">Perfil de cobro (opcional)</Label>
                <select
                  value={profileId}
                  onChange={(e) => setProfileId(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="">Ninguno / texto personalizado</option>
                  {paymentProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.emoji} {p.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">Datos de cobro (opcional)</Label>
              <Textarea
                value={customDetails}
                onChange={(e) => setCustomDetails(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Alias, cuenta, enlace o nota"
              />
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={handleDecline}
                disabled={isPending}
              >
                Rechazar
              </Button>
              <Button
                type="button"
                className="flex-1"
                onClick={handleAccept}
                disabled={isPending}
              >
                {isPending ? 'Uniéndome...' : 'Aceptar'}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </main>
  );
}
