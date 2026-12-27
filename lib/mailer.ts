interface MailerResult {
  ok: boolean;
  error?: string;
}

const MAILER_URL =
  process.env.MAILER_API_URL?.trim() || 'https://tuco.eze.net.ar/api/send';

async function sendTemplateEmail(params: {
  to: string;
  template: string;
  templateVersion: number;
  sender: string;
  params: Record<string, unknown>;
  idempotencyKey: string;
}): Promise<MailerResult> {
  const apiKey = process.env.MAILER_API_KEY?.trim();
  if (!apiKey) {
    console.warn(
      `[mailer] MAILER_API_KEY not configured — skipped ${params.template} to ${params.to}`
    );
    return { ok: false, error: 'MAILER_API_KEY no configurada' };
  }

  const environment = process.env.MAILER_ENV?.trim() || 'production';

  try {
    const res = await fetch(MAILER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        to: params.to,
        sender: params.sender,
        template: params.template,
        templateVersion: params.templateVersion,
        params: params.params,
        idempotencyKey: params.idempotencyKey,
        environment
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(
        `[mailer] ${params.template} failed (${res.status}): ${body.slice(0, 200)}`
      );
      return { ok: false, error: `Error del servicio de email (${res.status})` };
    }

    return { ok: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Error de red enviando email';
    console.error(`[mailer] ${params.template} error:`, message);
    return { ok: false, error: message };
  }
}

export async function sendTripInviteEmail(params: {
  to: string;
  inviterName: string;
  tripName: string;
  startDateLabel: string;
  endDateLabel: string;
  inviteUrl: string;
  inviteToken: string;
  expiresAtIso: string;
  idempotencyKey: string;
}): Promise<MailerResult> {
  return sendTemplateEmail({
    to: params.to,
    sender: 'no-reply-gastos',
    template: 'gastos-trip-invite',
    templateVersion: 1,
    idempotencyKey: params.idempotencyKey,
    params: {
      inviterName: params.inviterName,
      tripName: params.tripName,
      startDateLabel: params.startDateLabel,
      endDateLabel: params.endDateLabel,
      inviteUrl: params.inviteUrl,
      inviteToken: params.inviteToken,
      expiresAtIso: params.expiresAtIso
    }
  });
}

export interface SettlementEmailTransferItem {
  counterpartyName: string;
  amountLabel: string;
  paymentDetails?: string | null;
}

export async function sendSettlementSummaryEmail(params: {
  to: string;
  recipientName: string;
  tripName: string;
  settlementLabel: string;
  isFinal: boolean;
  currency: string;
  outgoing: SettlementEmailTransferItem[];
  incoming: SettlementEmailTransferItem[];
  tripUrl: string;
  idempotencyKey: string;
}): Promise<MailerResult> {
  return sendTemplateEmail({
    to: params.to,
    sender: 'no-reply-gastos',
    template: 'gastos-settlement-summary',
    templateVersion: 1,
    idempotencyKey: params.idempotencyKey,
    params: {
      recipientName: params.recipientName,
      tripName: params.tripName,
      settlementLabel: params.settlementLabel,
      isFinal: params.isFinal,
      currency: params.currency,
      outgoing: params.outgoing.map((item) => ({
        toName: item.counterpartyName,
        amountFormatted: item.amountLabel,
        paymentDetails: item.paymentDetails ?? null
      })),
      incoming: params.incoming.map((item) => ({
        fromName: item.counterpartyName,
        amountFormatted: item.amountLabel
      })),
      tripUrl: params.tripUrl
    }
  });
}
