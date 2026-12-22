import { randomUUID } from 'node:crypto';
import { query, transaction } from '@/lib/db';
import { isAdmin, sign } from '@/lib/security';
import { createPayment, handleWebhook } from '@/lib/payments';
import { retryPendingLeads } from '@/lib/leads';
import { sendNotifications } from '@/lib/notify';

export const dynamic = 'force-dynamic';

const denied = () => Response.json({ error: 'Wrong admin password' }, { status: 401 });

async function status() {
  const [providers, pending, failed, events, settings] = await Promise.all([
    query(`SELECT id, name, active, subscription_active, remaining_quota, monthly_quota FROM providers ORDER BY id`),
    query(`SELECT id, customer_name, mobile, service_id, pending_reason FROM leads WHERE status = 'PENDING' ORDER BY id`),
    query(`SELECT n.id, a.lead_id, a.provider_id, n.status, n.attempts, n.last_error FROM notifications n
           JOIN lead_assignments a ON a.id = n.assignment_id WHERE n.status <> 'SENT' ORDER BY n.id`),
    query(`SELECT event_id, payment_id, type, outcome, delivery_count, received_at FROM payment_events
           ORDER BY received_at DESC LIMIT 20`),
    query(`SELECT value FROM settings WHERE key = 'fail_notifications'`),
  ]);
  return {
    providers: providers.rows,
    pendingLeads: pending.rows,
    unsentNotifications: failed.rows,
    paymentEvents: events.rows,
    failNotifications: settings.rows[0]?.value === 'true',
  };
}

// Builds a signed callback like a payment gateway would. The secret stays on the server.
async function simulate(providerId, paymentStatus, mode) {
  const payment = await createPayment(providerId);
  const body = JSON.stringify({ eventId: `evt_${randomUUID()}`, paymentId: payment.id, status: paymentStatus });
  const signature = mode === 'invalid' ? '0'.repeat(64) : sign(body);
  const deliveries = [];
  if (mode === 'duplicate') {
    // Three at the same moment: only one may take effect.
    deliveries.push(...(await Promise.all([1, 2, 3].map(() => handleWebhook(body, signature)))));
  } else {
    deliveries.push(await handleWebhook(body, signature));
  }
  return { paymentId: payment.id, providerId, responses: deliveries };
}

export async function GET(request) {
  if (!isAdmin(request)) return denied();
  return Response.json(await status());
}

export async function POST(request) {
  if (!isAdmin(request)) return denied();
  const { action, providerId = 1 } = (await request.json().catch(() => null)) ?? {};
  const id = Number(providerId);
  if (!Number.isInteger(id) || id < 1 || id > 8) return Response.json({ error: 'Invalid provider' }, { status: 400 });

  let result;
  switch (action) {
    case 'payment-success': result = await simulate(id, 'success'); break;
    case 'payment-failed': result = await simulate(id, 'failed'); break;
    case 'payment-duplicate': result = await simulate(id, 'success', 'duplicate'); break;
    case 'payment-invalid-signature': result = await simulate(id, 'success', 'invalid'); break;
    case 'retry-allocations': result = await retryPendingLeads(); break;
    case 'retry-notifications': {
      const { rows } = await query("SELECT assignment_id FROM notifications WHERE status <> 'SENT'");
      const sent = await sendNotifications(rows.map((r) => r.assignment_id));
      result = { retried: sent.length, sent: sent.filter((n) => n.status === 'SENT').length };
      break;
    }
    case 'toggle-notification-failure': {
      const { rows } = await query(
        `UPDATE settings SET value = CASE value WHEN 'true' THEN 'false' ELSE 'true' END
         WHERE key = 'fail_notifications' RETURNING value`
      );
      result = { failNotifications: rows[0].value === 'true' };
      break;
    }
    case 'toggle-provider': {
      const { rows } = await query('UPDATE providers SET active = NOT active WHERE id = $1 RETURNING name, active', [id]);
      result = rows[0];
      break;
    }
    case 'reset-data':
      await transaction(async (client) => {
        await client.query('TRUNCATE leads, lead_assignments, notifications, payments, payment_events RESTART IDENTITY');
        await client.query('UPDATE providers SET active = TRUE, subscription_active = FALSE, remaining_quota = monthly_quota');
        await client.query('UPDATE rotation_state SET last_provider_id = 0');
        await client.query("UPDATE settings SET value = 'false' WHERE key = 'fail_notifications'");
      });
      result = { message: 'All leads and payments cleared, quotas restored' };
      break;
    default:
      return Response.json({ error: 'Unknown action' }, { status: 400 });
  }
  return Response.json(result);
}
