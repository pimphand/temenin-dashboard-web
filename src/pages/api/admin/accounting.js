import { adminDataError, authorizeAdmin } from '../../../lib/admin-content.js';
import { json, readJson } from '../../../lib/http.js';
import { accountingRequest } from '../../../lib/postgrest.js';
import { normalizeEmail } from '../../../lib/security.js';

export const prerender = false;

export async function POST(context) {
  const denied = authorizeAdmin(context, true);
  if (denied) return denied;
  const body = await readJson(context.request);
  if (!body || typeof body !== 'object') return json({ error: 'invalid_input' }, 400);
  const partnerId = Number(body.partnerId);
  const validPartner = Number.isInteger(partnerId) && partnerId > 0 && partnerId <= 2147483647;
  const admin = context.locals.admin;
  try {
    if (body.kind === 'link') {
      const email = normalizeEmail(body.email);
      if (!email || !validPartner) return json({ error: 'invalid_input' }, 400);
      await accountingRequest('admin', admin.id, 'link_partner_account', { p_partner_id: partnerId, p_email: email });
      return json({ ok: true });
    }

    const { kind, date } = body;
    const evidence = typeof body.evidence === 'string' ? body.evidence.trim() : '';
    const orderRef = typeof body.orderRef === 'string' ? body.orderRef.trim() : '';
    const amount = Number(body.amount);
    const reversal = kind === 'reversal';
    if (!['payment', 'refund', 'payout', 'reversal'].includes(kind) ||
      typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !evidence || evidence.length > 200 ||
      (reversal ? !/^[1-9]\d{0,17}$/.test(body.reverses ?? '') :
        !orderRef || orderRef.length > 120 || !Number.isInteger(amount) || amount < 1 || amount > 2147483647) ||
      (kind === 'payment' && !validPartner)) return json({ error: 'invalid_input' }, 400);

    const id = await accountingRequest('admin', admin.id, 'record_order_transaction', {
      p_kind: kind, p_order_ref: reversal ? null : orderRef, p_partner_id: kind === 'payment' ? partnerId : null,
      p_amount: reversal ? null : amount, p_evidence: evidence, p_date: date, p_reverses: reversal ? body.reverses : null,
    });
    return json({ id });
  } catch (error) {
    const codes = { PT400: 400, PT404: 404, PT409: 409, '23505': 409, '22007': 400, '22008': 400 };
    if (codes[error?.code]) return json({ error: error.code, reason: error.code.startsWith('PT') ? error.reason : undefined }, codes[error.code]);
    return adminDataError(error);
  }
}
