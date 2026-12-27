'use client';

import {
  Archive,
  Link2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserPlus
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  archiveCategoryAction,
  closeTripAction,
  createGhostMemberAction,
  createInviteLinkAction,
  deleteInviteLinkAction,
  inviteByEmailAction,
  linkGhostMemberByEmailAction,
  mergeGhostIntoActiveMemberAction,
  recalculateOpenFxAction,
  removeMemberAction,
  resendInvitationAction,
  revokeInvitationAction,
  toggleInviteLinkAction,
  updateMyTripPaymentAction,
  updateTripSettingsAction,
  upsertCategoryAction
} from '@/app/app/viajes/[tripId]/actions';
import { CategoryIcon } from '@/components/category-icon';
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
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  ARS_RATE_SOURCES,
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  EXTRA_CURRENCIES,
  PRIORITY_CURRENCIES
} from '@/lib/constants';
import type { TripDetailDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

export function SettingsTab({ trip }: { trip: TripDetailDTO }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const isAdmin = trip.myRole === 'ADMIN';
  const isClosed = trip.status === 'CLOSED';
  const canEditTrip = isAdmin && !isClosed;

  // Trip info state
  const [name, setName] = useState(trip.name);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [endDate, setEndDate] = useState(trip.endDate);
  const [budget, setBudget] = useState(
    trip.budgetPerPerson !== null ? String(trip.budgetPerPerson) : ''
  );
  const [requireConfirm, setRequireConfirm] = useState(
    trip.requireReceiverConfirm
  );
  const [baseCurrency, setBaseCurrency] = useState(trip.baseCurrency);
  const [allowedCurrencies, setAllowedCurrencies] = useState<string[]>(
    trip.allowedCurrencies
  );
  const [arsRateSource, setArsRateSource] = useState(trip.arsRateSource);
  const [fixedRates, setFixedRates] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(trip.fixedFxRates)) {
      out[k] = String(v);
    }
    return out;
  });
  const [showExtraCurrencies, setShowExtraCurrencies] = useState(false);

  // My trip payment profile
  const myMember = trip.members.find((m) => m.id === trip.myMemberId);
  const [myProfileId, setMyProfileId] = useState(
    myMember?.paymentProfileId ?? ''
  );
  const [myCustomDetails, setMyCustomDetails] = useState(
    myMember?.customPaymentDetails ?? ''
  );

  // Categories
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState<string>('tag');
  const [catColor, setCatColor] = useState<string>(CATEGORY_COLOR_OPTIONS[0]);

  // Members & Invites
  const [ghostName, setGhostName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [linkMaxUses, setLinkMaxUses] = useState('');
  const [linkingGhost, setLinkingGhost] = useState<{
    id: string;
    displayName: string;
  } | null>(null);
  const [linkEmail, setLinkEmail] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');

  const activeMembersForMerge = trip.members.filter((m) => m.status === 'ACTIVE');

  const openLinkGhost = (member: { id: string; displayName: string }) => {
    setLinkingGhost(member);
    setLinkEmail('');
    setMergeTargetId(activeMembersForMerge[0]?.id ?? '');
  };

  const handleLinkGhostByEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkingGhost || !linkEmail.trim()) return;
    startTransition(async () => {
      const res = await linkGhostMemberByEmailAction(trip.id, linkingGhost.id, {
        email: linkEmail.trim()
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
      setLinkingGhost(null);
      setLinkEmail('');
      router.refresh();
    });
  };

  const handleMergeGhost = () => {
    if (!linkingGhost || !mergeTargetId) return;
    startTransition(async () => {
      const res = await mergeGhostIntoActiveMemberAction(
        trip.id,
        linkingGhost.id,
        mergeTargetId
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Gastos transferidos correctamente');
      setLinkingGhost(null);
      router.refresh();
    });
  };

  // Close trip modal
  const [closeOpen, setCloseOpen] = useState(false);
  const [check1, setCheck1] = useState(false);
  const [check2, setCheck2] = useState(false);
  const [confirmName, setConfirmName] = useState('');

  const closeBlockReason = (() => {
    if (isClosed) return 'El viaje ya está cerrado.';
    if (trip.unconsolidatedExpenseCount > 0) {
      return `Hay ${trip.unconsolidatedExpenseCount} gasto${trip.unconsolidatedExpenseCount === 1 ? '' : 's'} sin consolidar.`;
    }
    if (trip.unconfirmedTransfersCount > 0) {
      return `Hay ${trip.unconfirmedTransfersCount} transferencia${trip.unconfirmedTransfersCount === 1 ? '' : 's'} sin confirmar.`;
    }
    if (trip.totalNets.some((n) => Math.abs(n.netBase) > 0.004)) {
      return 'Hay saldos pendientes por saldar.';
    }
    return null;
  })();

  const toggleCurrency = (code: string) => {
    setAllowedCurrencies((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1) return prev;
        const next = prev.filter((c) => c !== code);
        if (!next.includes(baseCurrency)) setBaseCurrency(next[0]);
        return next;
      }
      return [...prev, code];
    });
  };

  const handleSaveTrip = (e: React.FormEvent) => {
    e.preventDefault();
    const fixedFxRates: Record<string, number> = {};
    for (const code of allowedCurrencies) {
      if (code === baseCurrency) continue;
      const raw = (fixedRates[code] ?? '').trim();
      if (!raw) continue;
      const n = Number(raw.replace(',', '.'));
      if (Number.isFinite(n) && n > 0) {
        fixedFxRates[code] = n;
      }
    }

    const budgetNum = budget.trim() ? Number(budget.replace(',', '.')) : null;

    startTransition(async () => {
      const res = await updateTripSettingsAction(trip.id, {
        name: name.trim(),
        startDate,
        endDate,
        allowedCurrencies,
        arsRateSource,
        fixedFxRates,
        budgetPerPerson: budgetNum,
        requireReceiverConfirm: requireConfirm
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Configuración guardada');
      router.refresh();
    });
  };

  const handleRecalcFx = () => {
    startTransition(async () => {
      const res = await recalculateOpenFxAction(trip.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${res.data.updatedCount} gastos recalculados`);
      router.refresh();
    });
  };

  const handleSaveMyPayment = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateMyTripPaymentAction(trip.id, {
        paymentProfileId: myProfileId || null,
        customPaymentDetails: myCustomDetails.trim() || null
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Datos de cobro actualizados');
      router.refresh();
    });
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    startTransition(async () => {
      const res = await upsertCategoryAction(trip.id, {
        name: catName.trim(),
        icon: catIcon,
        color: catColor
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Categoría agregada');
      setCatName('');
      router.refresh();
    });
  };

  const handleToggleCategory = (
    cat: TripDetailDTO['categories'][number],
    archive: boolean
  ) => {
    startTransition(async () => {
      const res = archive
        ? await archiveCategoryAction(trip.id, cat.id)
        : await upsertCategoryAction(trip.id, {
            id: cat.id,
            name: cat.name,
            icon: cat.icon,
            color: cat.color,
            sortOrder: cat.sortOrder
          });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(archive ? 'Categoría archivada' : 'Categoría restaurada');
      router.refresh();
    });
  };

  const handleAddGhost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ghostName.trim()) return;
    startTransition(async () => {
      const res = await createGhostMemberAction(trip.id, {
        displayName: ghostName.trim()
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

  const handleRemoveMember = (memberId: string) => {
    startTransition(async () => {
      const res = await removeMemberAction(trip.id, memberId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Participante quitado');
      router.refresh();
    });
  };

  const handleInviteEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    startTransition(async () => {
      const res = await inviteByEmailAction(trip.id, {
        email: inviteEmail.trim()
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
      setInviteEmail('');
      router.refresh();
    });
  };

  const handleCreateLink = () => {
    const parsedMax = linkMaxUses.trim() ? Number(linkMaxUses) : null;
    startTransition(async () => {
      const res = await createInviteLinkAction(trip.id, {
        maxUses: parsedMax
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Enlace creado');
      setLinkMaxUses('');
      router.refresh();
    });
  };

  const handleCloseTrip = () => {
    startTransition(async () => {
      const res = await closeTripAction(trip.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Viaje cerrado');
      setCloseOpen(false);
      router.refresh();
    });
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="space-y-6">
      {!isAdmin && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/60 px-3.5 py-2.5 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>Solo lectura. Solo la administración puede editar el viaje.</span>
        </div>
      )}

      {/* Personal payment details in this trip (available to every active member) */}
      <Card className="p-4">
        <form onSubmit={handleSaveMyPayment} className="space-y-3">
          <h2 className="text-sm font-semibold">Mi forma de cobro en este viaje</h2>

          {trip.myPaymentProfiles.length > 0 && (
            <div className="space-y-1">
              <Label className="text-xs">Perfil guardado</Label>
              <select
                value={myProfileId}
                onChange={(e) => setMyProfileId(e.target.value)}
                disabled={isClosed}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="">Ninguno / texto personalizado</option>
                {trip.myPaymentProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.emoji} {p.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-xs">Texto personalizado (opcional)</Label>
            <Textarea
              value={myCustomDetails}
              onChange={(e) => setMyCustomDetails(e.target.value)}
              disabled={isClosed}
              rows={3}
              maxLength={1000}
              placeholder="Alias, cuenta, enlace o nota para este viaje"
            />
          </div>

          {!isClosed && (
            <Button type="submit" size="sm" disabled={isPending}>
              Guardar cobro
            </Button>
          )}
        </form>
      </Card>

      {/* Trip settings */}
      <Card className="p-4">
        <form onSubmit={handleSaveTrip} className="space-y-4">
          <h2 className="text-sm font-semibold">Viaje y monedas</h2>

          <div className="space-y-1.5">
            <Label htmlFor="cfg-name">Nombre</Label>
            <Input
              id="cfg-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canEditTrip}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cfg-start">Inicio</Label>
              <DatePicker
                id="cfg-start"
                value={startDate}
                onChange={(next) => {
                  setStartDate(next);
                  if (next > endDate) setEndDate(next);
                }}
                disabled={!canEditTrip}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfg-end">Fin</Label>
              <DatePicker
                id="cfg-end"
                value={endDate}
                min={startDate}
                onChange={setEndDate}
                disabled={!canEditTrip}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cfg-budget">
                Presupuesto por persona ({baseCurrency})
              </Label>
              <Input
                id="cfg-budget"
                type="text"
                inputMode="decimal"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                disabled={!canEditTrip}
                placeholder="Sin límite"
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfg-ars">Dólar ARS</Label>
              <select
                id="cfg-ars"
                value={arsRateSource}
                onChange={(e) => setArsRateSource(e.target.value)}
                disabled={!canEditTrip}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-60"
              >
                {ARS_RATE_SOURCES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Monedas habilitadas</Label>
            <div className="flex flex-wrap gap-1.5">
              {PRIORITY_CURRENCIES.map((c) => {
                const selected = allowedCurrencies.includes(c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    disabled={!canEditTrip}
                    onClick={() => toggleCurrency(c.code)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60',
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card hover:bg-secondary'
                    )}
                  >
                    <span>{c.flag}</span>
                    <span>{c.code}</span>
                  </button>
                );
              })}
              {canEditTrip && (
                <button
                  type="button"
                  onClick={() => setShowExtraCurrencies((v) => !v)}
                  className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-secondary"
                >
                  {showExtraCurrencies ? 'Menos' : 'Más'}
                </button>
              )}
            </div>

            {showExtraCurrencies && canEditTrip && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {EXTRA_CURRENCIES.map((c) => {
                  const selected = allowedCurrencies.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => toggleCurrency(c.code)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card hover:bg-secondary'
                      )}
                    >
                      <span>{c.flag}</span>
                      <span>{c.code}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cfg-base">Moneda base</Label>
            <Input
              id="cfg-base"
              value={baseCurrency}
              disabled
              className="sm:max-w-xs"
            />
          </div>

          {allowedCurrencies.filter((c) => c !== baseCurrency).length > 0 && (
            <div className="space-y-2 rounded-lg border border-border bg-secondary/40 p-3">
              <p className="text-xs font-semibold">Tipos de cambio fijos</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {allowedCurrencies
                  .filter((c) => c !== baseCurrency)
                  .map((code) => (
                    <div key={code} className="flex items-center gap-2 text-xs">
                      <span className="w-16 shrink-0 font-medium">
                        1 {code} =
                      </span>
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={fixedRates[code] ?? ''}
                        onChange={(e) =>
                          setFixedRates((prev) => ({
                            ...prev,
                            [code]: e.target.value
                          }))
                        }
                        disabled={!canEditTrip}
                        placeholder="Automático"
                        className="h-8 text-xs tabular-nums"
                      />
                      <span className="shrink-0 text-muted-foreground">
                        {baseCurrency}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={requireConfirm}
              onChange={(e) => setRequireConfirm(e.target.checked)}
              disabled={!canEditTrip}
              className="rounded border-input text-primary focus:ring-ring"
            />
            Pedir confirmación del receptor al pagar
          </label>

          {canEditTrip && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" size="sm" disabled={isPending}>
                Guardar cambios
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRecalcFx}
                disabled={isPending}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Recalcular gastos abiertos
              </Button>
            </div>
          )}
        </form>
      </Card>

      {/* Categories manager */}
      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Categorías</h2>

        <div className="space-y-1.5">
          {trip.categories.map((cat) => (
            <div
              key={cat.id}
              className={cn(
                'flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2',
                cat.isArchived && 'opacity-50'
              )}
            >
              <div className="flex items-center gap-2 text-sm">
                <CategoryIcon
                  name={cat.icon}
                  className="h-4 w-4"
                  style={{ color: cat.color }}
                />
                <span>{cat.name}</span>
                {cat.isArchived && (
                  <Badge variant="secondary">Archivada</Badge>
                )}
              </div>
              {canEditTrip && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => handleToggleCategory(cat, !cat.isArchived)}
                  disabled={isPending}
                  aria-label={cat.isArchived ? 'Restaurar' : 'Archivar'}
                >
                  {cat.isArchived ? (
                    <RotateCcw className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </Button>
              )}
            </div>
          ))}
        </div>

        {canEditTrip && (
          <form onSubmit={handleAddCategory} className="space-y-2.5 border-t border-border pt-3">
            <div className="flex gap-2">
              <Input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Nueva categoría"
                maxLength={40}
              />
              <Button type="submit" size="sm" disabled={isPending}>
                <Plus className="h-4 w-4" />
                Agregar
              </Button>
            </div>
            <div className="flex flex-wrap gap-1">
              {CATEGORY_ICON_OPTIONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setCatIcon(ic)}
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-md border transition-colors',
                    catIcon === ic
                      ? 'border-primary bg-accent'
                      : 'border-border hover:bg-secondary'
                  )}
                >
                  <CategoryIcon name={ic} className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_COLOR_OPTIONS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setCatColor(col)}
                  className={cn(
                    'h-5 w-5 rounded-full border-2',
                    catColor === col ? 'border-foreground' : 'border-transparent'
                  )}
                  style={{ backgroundColor: col }}
                  aria-label={`Color ${col}`}
                />
              ))}
            </div>
          </form>
        )}
      </Card>

      {/* Members & Invites */}
      <Card className="space-y-4 p-4">
        <h2 className="text-sm font-semibold">Participantes</h2>

        <div className="space-y-2">
          {trip.members.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-medium">
                    {m.displayName}
                  </span>
                  {m.role === 'ADMIN' && <Badge variant="default">Admin</Badge>}
                  {m.status === 'ACTIVE' && (
                    <Badge variant="positive">Activo</Badge>
                  )}
                  {m.status === 'PENDING_INVITE' && (
                    <Badge variant="warning">Pendiente</Badge>
                  )}
                  {m.status === 'GHOST' && (
                    <Badge variant="secondary">Sin cuenta</Badge>
                  )}
                </div>
                {m.invitedEmail && (
                  <p className="truncate text-xs text-muted-foreground">
                    {m.invitedEmail}
                  </p>
                )}
              </div>

              {canEditTrip && m.id !== trip.myMemberId && (
                <div className="flex shrink-0 items-center gap-1">
                  {m.status === 'GHOST' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() =>
                        openLinkGhost({ id: m.id, displayName: m.displayName })
                      }
                      disabled={isPending}
                    >
                      Vincular
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-negative"
                    onClick={() => handleRemoveMember(m.id)}
                    disabled={isPending}
                    aria-label={`Quitar a ${m.displayName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>

        {canEditTrip && (
          <div className="space-y-4 border-t border-border pt-4">
            {/* Ghost member */}
            <form onSubmit={handleAddGhost} className="space-y-1.5">
              <Label className="text-xs">Agregar sin cuenta</Label>
              <div className="flex gap-2">
                <Input
                  value={ghostName}
                  onChange={(e) => setGhostName(e.target.value)}
                  placeholder="Nombre"
                  maxLength={60}
                />
                <Button type="submit" variant="outline" size="sm" disabled={isPending}>
                  <UserPlus className="h-4 w-4" />
                  Sumar
                </Button>
              </div>
            </form>

            {/* Invite by email */}
            <form onSubmit={handleInviteEmail} className="space-y-1.5">
              <Label className="text-xs">Invitar por email</Label>
              <div className="flex gap-2">
                <Input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="tu@email.com"
                />
                <Button type="submit" variant="outline" size="sm" disabled={isPending}>
                  <Mail className="h-4 w-4" />
                  Invitar
                </Button>
              </div>
            </form>

            {/* Pending email invitations */}
            {trip.invitations.length > 0 && (
              <div className="space-y-1.5">
                {trip.invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/50 px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium">{inv.email}</span>
                      <Badge variant="outline">{inv.status}</Badge>
                    </div>
                    {inv.status === 'PENDING' && (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() =>
                            startTransition(async () => {
                              const res = await resendInvitationAction(
                                trip.id,
                                inv.id
                              );
                              if (!res.ok) toast.error(res.error);
                              else if (res.data.emailSent)
                                toast.success('Invitación reenviada por mail');
                              else
                                toast.warning(
                                  'Se renovó la invitación, pero falló el envío del mail'
                                );
                            })
                          }
                        >
                          Reenviar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-negative"
                          onClick={() =>
                            startTransition(async () => {
                              const res = await revokeInvitationAction(
                                trip.id,
                                inv.id
                              );
                              if (!res.ok) toast.error(res.error);
                              else {
                                toast.success('Revocada');
                                router.refresh();
                              }
                            })
                          }
                        >
                          Revocar
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Shareable invite links */}
            <div className="space-y-2">
              <Label className="text-xs">Enlaces de invitación</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={linkMaxUses}
                  onChange={(e) => setLinkMaxUses(e.target.value)}
                  placeholder="Usos máx (opcional)"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCreateLink}
                  disabled={isPending}
                >
                  <Link2 className="h-4 w-4" />
                  Crear
                </Button>
              </div>

              {trip.inviteLinks.length > 0 && (
                <div className="space-y-1.5">
                  {trip.inviteLinks.map((lnk) => {
                    const url = `${origin}/unirse/${lnk.token}`;
                    return (
                      <div
                        key={lnk.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/50 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Badge variant={lnk.isActive ? 'positive' : 'secondary'}>
                            {lnk.isActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                          <span className="tabular-nums text-muted-foreground">
                            {lnk.usesCount}
                            {lnk.maxUses ? `/${lnk.maxUses}` : ''} usos
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CopyButton
                            value={url}
                            label="Copiar"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            toastMessage="Enlace copiado"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() =>
                              startTransition(async () => {
                                const res = await toggleInviteLinkAction(
                                  trip.id,
                                  lnk.id,
                                  !lnk.isActive
                                );
                                if (!res.ok) toast.error(res.error);
                                else router.refresh();
                              })
                            }
                          >
                            {lnk.isActive ? 'Pausar' : 'Activar'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-negative"
                            onClick={() =>
                              startTransition(async () => {
                                const res = await deleteInviteLinkAction(
                                  trip.id,
                                  lnk.id
                                );
                                if (!res.ok) toast.error(res.error);
                                else router.refresh();
                              })
                            }
                            aria-label="Eliminar enlace"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Close trip (ADMIN only) */}
      {isAdmin && !isClosed && (
        <Card className="space-y-3 border-negative/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-negative">Cerrar viaje</h2>
              {closeBlockReason && (
                <p className="text-xs text-muted-foreground">{closeBlockReason}</p>
              )}
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!trip.canCloseTrip || isPending}
              onClick={() => {
                setCheck1(false);
                setCheck2(false);
                setConfirmName('');
                setCloseOpen(true);
              }}
            >
              Cerrar viaje
            </Button>
          </div>
        </Card>
      )}

      {/* Multi-step irreversible close dialog */}
      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar cierre irreversible</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={check1}
                onChange={(e) => setCheck1(e.target.checked)}
                className="mt-0.5 rounded border-input text-primary focus:ring-ring"
              />
              <span>Confirmo que todas las transferencias fueron recibidas.</span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={check2}
                onChange={(e) => setCheck2(e.target.checked)}
                className="mt-0.5 rounded border-input text-primary focus:ring-ring"
              />
              <span>Entiendo que el viaje quedará en solo lectura.</span>
            </label>
            <div className="space-y-1 pt-1">
              <Label htmlFor="confirm-trip-name" className="text-xs">
                Escribí «{trip.name}» para confirmar
              </Label>
              <Input
                id="confirm-trip-name"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                placeholder={trip.name}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCloseOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                !check1 ||
                !check2 ||
                confirmName.trim() !== trip.name ||
                isPending
              }
              onClick={handleCloseTrip}
            >
              {isPending ? 'Cerrando...' : 'Cerrar definitivamente'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link ghost participant dialog */}
      <Dialog
        open={Boolean(linkingGhost)}
        onOpenChange={(open) => {
          if (!open) setLinkingGhost(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Vincular a {linkingGhost?.displayName}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <form onSubmit={handleLinkGhostByEmail} className="space-y-2">
              <Label htmlFor="link-ghost-email" className="text-xs">
                Invitar por email
              </Label>
              <div className="flex gap-2">
                <Input
                  id="link-ghost-email"
                  type="email"
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  placeholder="amigo@ejemplo.com"
                  disabled={isPending}
                  required
                />
                <Button
                  type="submit"
                  disabled={isPending || !linkEmail.trim()}
                >
                  Enviar invitación
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Al aceptar la invitación, hereda todos sus gastos y saldos.
              </p>
            </form>

            {activeMembersForMerge.length > 0 && (
              <div className="space-y-2 border-t border-border pt-4">
                <Label htmlFor="merge-target-select" className="text-xs">
                  Vincular con miembro activo
                </Label>
                <div className="flex gap-2">
                  <select
                    id="merge-target-select"
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                    disabled={isPending}
                    className="flex h-10 flex-1 rounded-lg border border-input bg-card px-3 text-sm"
                  >
                    {activeMembersForMerge.map((am) => (
                      <option key={am.id} value={am.id}>
                        {am.displayName}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isPending || !mergeTargetId}
                    onClick={handleMergeGhost}
                  >
                    Transferir gastos
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Reasigna todos los gastos y transferencias al miembro elegido.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLinkingGhost(null)}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
