import { query } from './db.js';

/**
 * Simulated email sender. It runs after the lead is committed, so a failure
 * never loses the lead. Already SENT notifications are skipped.
 */
export async function sendNotifications(assignmentIds) {
  if (!assignmentIds.length) return [];
  const { rows } = await query(
    `UPDATE notifications n SET
       attempts = attempts + 1,
       status = CASE WHEN s.value = 'true' THEN 'FAILED' ELSE 'SENT' END,
       last_error = CASE WHEN s.value = 'true' THEN 'Simulated email service failure' END
     FROM settings s
     WHERE s.key = 'fail_notifications' AND n.assignment_id = ANY($1::int[]) AND n.status <> 'SENT'
     RETURNING n.id, n.status`,
    [assignmentIds]
  );
  return rows;
}
