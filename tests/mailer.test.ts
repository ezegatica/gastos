import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalEnv = { ...process.env };

describe('lib/mailer Tuco contract', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.MAILER_API_URL = 'https://tuco.eze.net.ar/api/send';
    process.env.MAILER_API_KEY = '  tuco_mk_test.secret  \n';
    process.env.MAILER_ENV = '  production  ';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('sendTripInviteEmail sends params, environment, and trimmed auth header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, logId: 'l1', status: 'sent' }), {
        status: 200
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const { sendTripInviteEmail } = await import('@/lib/mailer');
    const res = await sendTripInviteEmail({
      to: 'amigo@ejemplo.com',
      inviterName: 'Ana',
      tripName: 'Bariloche',
      startDateLabel: '12 ene',
      endDateLabel: '18 ene',
      inviteUrl: 'https://gastos.ezegatica.com/invitar/tok123',
      inviteToken: 'tok123',
      expiresAtIso: '2027-01-03T00:00:00.000Z',
      idempotencyKey: 'gastos-invite-1'
    });

    expect(res).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://tuco.eze.net.ar/api/send');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer tuco_mk_test.secret'
    );

    const body = JSON.parse(String(init.body));
    expect(body.variables).toBeUndefined();
    expect(body.env).toBeUndefined();
    expect(body.environment).toBe('production');
    expect(body.sender).toBe('no-reply-gastos');
    expect(body.template).toBe('gastos-trip-invite');
    expect(body.templateVersion).toBe(1);
    expect(body.to).toBe('amigo@ejemplo.com');
    expect(body.params).toEqual({
      inviterName: 'Ana',
      tripName: 'Bariloche',
      startDateLabel: '12 ene',
      endDateLabel: '18 ene',
      inviteUrl: 'https://gastos.ezegatica.com/invitar/tok123',
      inviteToken: 'tok123',
      expiresAtIso: '2027-01-03T00:00:00.000Z'
    });
  });

  it('sendSettlementSummaryEmail maps outgoing/incoming to exact template keys', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, logId: 'l2', status: 'sent' }), {
        status: 200
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const { sendSettlementSummaryEmail } = await import('@/lib/mailer');
    const res = await sendSettlementSummaryEmail({
      to: 'user@example.com',
      recipientName: 'Sofi',
      tripName: 'Bariloche',
      settlementLabel: 'Corte 1',
      isFinal: false,
      currency: 'ARS',
      outgoing: [
        {
          counterpartyName: 'Mili',
          amountLabel: 'ARS $12.500',
          paymentDetails: 'mili.viajes.mp'
        }
      ],
      incoming: [
        {
          counterpartyName: 'Lucho',
          amountLabel: 'ARS $5.000'
        }
      ],
      tripUrl: 'https://gastos.ezegatica.com/app/viajes/trip1',
      idempotencyKey: 'gastos-settle-1'
    });

    expect(res).toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.template).toBe('gastos-settlement-summary');
    expect(body.params.outgoing).toEqual([
      {
        toName: 'Mili',
        amountFormatted: 'ARS $12.500',
        paymentDetails: 'mili.viajes.mp'
      }
    ]);
    expect(body.params.incoming).toEqual([
      {
        fromName: 'Lucho',
        amountFormatted: 'ARS $5.000'
      }
    ]);
  });
});
