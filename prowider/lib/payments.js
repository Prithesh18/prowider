import { transaction, query, CURRENT_PERIOD } from './db.js';
import { verifySignature } from './security.js';

export async function createPayment(providerId) {
  const { rows } = await query(
    `INSERT INTO payments (provider_id)
     SELECT id FROM providers WHERE id = $1
     RETURNING id, provider_id, status`,
    [providerId]
  );
  return rows[0] ?? null;
}

export async function handleWebhook(rawBody, signature) {
  if (!verifySignature(rawBody, signature)) return { code: 401, body: { error: 'Invalid signature' } };

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { code: 400, body: { error: 'Body is not valid JSON' } };
  }
  const { eventId, paymentId, status } = event ?? {};
  if (typeof eventId !== 'string' || !eventId || !Number.isInteger(paymentId) || !['success', 'failed'].includes(status)) {
    return { code: 400, body: { error: 'Expected eventId, paymentId and status (success or failed)' } };
  }

  return transaction(async (client) => {
    // Locking the payment makes duplicate deliveries wait for the first one.
    const { rows: [payment] } = await client.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId]);
    if (!payment) return { code: 404, body: { error: 'Payment not found' } };

    const outcome = payment.status !== 'PENDING' ? 'IGNORED_ALREADY_PROCESSED'
      : status === 'success' ? 'ACTIVATED' : 'PAYMENT_FAILED';

    const { rowCount } = await client.query(
      `INSERT INTO payment_events (event_id, payment_id, type, outcome)
       VALUES ($1, $2, $3, $4) ON CONFLICT (event_id) DO NOTHING`,
      [eventId, paymentId, `payment.${status}`, outcome]
    );
    if (!rowCount) {
      await client.query('UPDATE payment_events SET delivery_count = delivery_count + 1 WHERE event_id = $1', [eventId]);
      return { code: 200, body: { duplicate: true, message: 'Event already processed. Nothing changed.' } };
    }
    if (outcome === 'ACTIVATED') {
      await client.query("UPDATE payments SET status = 'SUCCESS' WHERE id = $1", [paymentId]);
      await client.query(
        `UPDATE providers SET subscription_active = TRUE, remaining_quota = monthly_quota,
         quota_period = ${CURRENT_PERIOD} WHERE id = $1`,
        [payment.provider_id]
      );
    } else if (outcome === 'PAYMENT_FAILED') {
      await client.query("UPDATE payments SET status = 'FAILED' WHERE id = $1", [paymentId]);
    }
    return { code: 200, body: { duplicate: false, outcome } };
  });
}
