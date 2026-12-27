import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({
  ensureDbUser: vi.fn().mockResolvedValue(null)
}));
vi.mock('@/lib/db', () => ({
  prisma: {}
}));

import {
  canViewInvitedEmail,
  PermissionError,
  requireTripOpen,
  resolveEffectivePaymentDetails
} from '../lib/permissions';

describe('permissions & privacy', () => {
  it('NEVER exposes payment details for non-ACTIVE members', () => {
    const profile = {
      title: 'Mercado Pago',
      emoji: '🏦',
      details: 'mi.alias.test'
    };

    expect(
      resolveEffectivePaymentDetails({
        status: 'GHOST',
        customPaymentDetails: 'secret.alias',
        paymentProfile: profile
      })
    ).toEqual({ details: null, title: null, emoji: null });

    expect(
      resolveEffectivePaymentDetails({
        status: 'PENDING_INVITE',
        customPaymentDetails: 'secret.alias',
        paymentProfile: profile
      })
    ).toEqual({ details: null, title: null, emoji: null });
  });

  it('prefers customPaymentDetails over linked paymentProfile for ACTIVE members', () => {
    const profile = {
      title: 'Banco Principal',
      emoji: '🏦',
      details: 'banco.alias.test'
    };

    expect(
      resolveEffectivePaymentDetails({
        status: 'ACTIVE',
        customPaymentDetails: 'alias.viaje.test',
        paymentProfile: profile
      })
    ).toEqual({
      details: 'alias.viaje.test',
      title: 'Banco Principal',
      emoji: '🏦'
    });

    expect(
      resolveEffectivePaymentDetails({
        status: 'ACTIVE',
        customPaymentDetails: '   ',
        paymentProfile: profile
      })
    ).toEqual({
      details: 'banco.alias.test',
      title: 'Banco Principal',
      emoji: '🏦'
    });
  });

  it('falls back to userDefaultPaymentProfile for ACTIVE members only', () => {
    const defaultProfile = {
      title: 'Default ARS',
      emoji: '🏦',
      details: 'default.alias.test'
    };

    expect(
      resolveEffectivePaymentDetails({
        status: 'ACTIVE',
        customPaymentDetails: null,
        paymentProfile: null,
        userDefaultPaymentProfile: defaultProfile
      })
    ).toEqual({
      details: 'default.alias.test',
      title: 'Default ARS',
      emoji: '🏦'
    });

    expect(
      resolveEffectivePaymentDetails({
        status: 'PENDING_INVITE',
        customPaymentDetails: null,
        paymentProfile: null,
        userDefaultPaymentProfile: defaultProfile
      })
    ).toEqual({ details: null, title: null, emoji: null });
  });

  it('only exposes invitedEmail to ADMIN or self', () => {
    expect(canViewInvitedEmail('ADMIN', 'u1', { userId: 'u2' })).toBe(true);
    expect(canViewInvitedEmail('MEMBER', 'u2', { userId: 'u2' })).toBe(true);
    expect(canViewInvitedEmail('MEMBER', 'u1', { userId: 'u2' })).toBe(false);
    expect(canViewInvitedEmail('MEMBER', 'u1', { userId: null })).toBe(false);
  });

  it('blocks mutations when trip is CLOSED', () => {
    expect(() => requireTripOpen({ status: 'ACTIVE' })).not.toThrow();
    expect(() => requireTripOpen({ status: 'CLOSED' })).toThrow(PermissionError);
  });
});
