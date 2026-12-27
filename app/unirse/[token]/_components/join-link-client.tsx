'use client';

import { Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { joinByLinkAction } from '@/app/unirse/[token]/actions';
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
  not_found: 'Enlace no encontrado',
  expired: 'Enlace vencido',
  revoked: 'Enlace desactivado',
  accepted: 'Enlace no disponible',
  declined: 'Enlace no disponible',
  trip_closed: 'El viaje está cerrado',
  full: 'Límite de usos o cupo alcanzado'
};

export function JoinLinkClient({
  token,
  preview,
  isAuthenticated,
  paymentProfiles
}: {
  token: string;
  preview: MinimalInvitePreview;
  isAuthenticated: boolean;
  paymentProfiles: SerializedPaymentProfile[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const defaultProfile =
    paymentProfiles.find((p) => p.isDefault) ?? paymentProfiles[0] ?? null;
  const [profileId, setProfileId] = useState(defaultProfile?.id ?? '');
  const [customDetails, setCustomDetails] = useState('');

  const handleJoin = () => {
    startTransition(async () => {
      const res = await joinByLinkAction(token, {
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
            <span>Creó {preview.inviterName}</span>
          </div>
        </div>

        {!preview.valid ? (
          <div className="space-y-3">
            <Badge variant="secondary">
              {preview.reason ? REASON_LABELS[preview.reason] : 'Enlace no disponible'}
            </Badge>
            <Button asChild variant="outline" className="w-full">
              <Link href="/app">Ir a mis viajes</Link>
            </Button>
          </div>
        ) : !isAuthenticated ? (
          <Button asChild size="lg" className="w-full">
            <Link
              href={`/api/auth/login?next=${encodeURIComponent(`/unirse/${token}`)}`}
            >
              Iniciar sesión para unirme
            </Link>
          </Button>
        ) : (
          <div className="space-y-4">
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

            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={handleJoin}
              disabled={isPending}
            >
              {isPending ? 'Uniéndome...' : 'Unirme al viaje'}
            </Button>
          </div>
        )}
      </Card>
    </main>
  );
}
