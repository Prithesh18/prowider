import { CURRENT_PERIOD } from './db.js';

/**
 * Assigns exactly 3 providers to a lead, or leaves it PENDING with a reason.
 * Must run inside a transaction.
 */
export async function allocateLead(client, leadId, serviceId) {
  // Lock providers in a fixed order. Concurrent allocations wait here, so
  // quota and rotation are always read fresh and deadlocks cannot occur.
  await client.query('SELECT id FROM providers ORDER BY id FOR UPDATE');

  // A new month starts a new quota cycle.
  await client.query(
    `UPDATE providers SET remaining_quota = monthly_quota, quota_period = ${CURRENT_PERIOD}
     WHERE quota_period <> ${CURRENT_PERIOD}`
  );

  const { rows: rules } = await client.query(
    `SELECT r.provider_id AS id, r.rule_type, p.name, p.active, p.remaining_quota
     FROM allocation_rules r JOIN providers p ON p.id = r.provider_id
     WHERE r.service_id = $1 ORDER BY r.provider_id`,
    [serviceId]
  );

  const mandatory = rules.filter((r) => r.rule_type === 'MANDATORY');
  const blocked = mandatory
    .filter((p) => !p.active || p.remaining_quota <= 0)
    .map((p) => `${p.name} is ${!p.active ? 'inactive' : 'out of quota'}`);
  if (blocked.length) return markPending(client, leadId, `Mandatory provider unavailable: ${blocked.join(', ')}`);

  // Round robin: continue after the provider picked last time.
  const { rows: [state] } = await client.query(
    'SELECT last_provider_id AS last FROM rotation_state WHERE service_id = $1 FOR UPDATE',
    [serviceId]
  );
  const eligible = rules.filter((r) => r.rule_type === 'POOL' && r.active && r.remaining_quota > 0);
  const ordered = [
    ...eligible.filter((p) => p.id > state.last),
    ...eligible.filter((p) => p.id <= state.last),
  ];
  const needed = 3 - mandatory.length;
  if (ordered.length < needed) {
    return markPending(client, leadId, `Not enough eligible providers (need ${needed}, found ${ordered.length})`);
  }
  const rotated = ordered.slice(0, needed);
  const chosen = [...mandatory, ...rotated].map((p) => p.id);

  const { rows: assignments } = await client.query(
    `INSERT INTO lead_assignments (lead_id, provider_id)
     SELECT $1, unnest($2::int[]) RETURNING id`,
    [leadId, chosen]
  );
  const assignmentIds = assignments.map((a) => a.id);
  await client.query(
    'INSERT INTO notifications (assignment_id) SELECT unnest($1::int[])',
    [assignmentIds]
  );
  await client.query(
    'UPDATE providers SET remaining_quota = remaining_quota - 1 WHERE id = ANY($1::int[])',
    [chosen]
  );
  await client.query(
    'UPDATE rotation_state SET last_provider_id = $2 WHERE service_id = $1',
    [serviceId, rotated.at(-1).id]
  );
  await client.query(
    "UPDATE leads SET status = 'ALLOCATED', pending_reason = NULL WHERE id = $1",
    [leadId]
  );
  return { status: 'ALLOCATED', providers: chosen, assignmentIds };
}

async function markPending(client, leadId, reason) {
  await client.query("UPDATE leads SET status = 'PENDING', pending_reason = $2 WHERE id = $1", [leadId, reason]);
  return { status: 'PENDING', reason, providers: [], assignmentIds: [] };
}
