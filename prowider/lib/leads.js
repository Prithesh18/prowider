import { transaction, query } from './db.js';
import { allocateLead } from './allocate.js';
import { sendNotifications } from './notify.js';

export function validateLead(body) {
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const lead = {
    name: text(body?.name),
    mobile: text(body?.mobile),
    city: text(body?.city),
    serviceId: Number(body?.serviceId),
    description: text(body?.description),
  };
  const errors = {};
  if (lead.name.length < 2 || lead.name.length > 100) errors.name = 'Name must be 2 to 100 characters';
  if (!/^\d{10}$/.test(lead.mobile)) errors.mobile = 'Mobile number must be exactly 10 digits';
  if (lead.city.length < 2 || lead.city.length > 100) errors.city = 'City must be 2 to 100 characters';
  if (![1, 2, 3].includes(lead.serviceId)) errors.serviceId = 'Choose a service';
  if (lead.description.length < 5 || lead.description.length > 1000) errors.description = 'Description must be 5 to 1000 characters';
  return { lead, errors: Object.keys(errors).length ? errors : null };
}

// Saving and allocating happen in ONE transaction: no half-finished leads.
export async function createLead(lead) {
  const result = await transaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO leads (customer_name, mobile, city, service_id, description)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ON CONSTRAINT leads_mobile_service_unique DO NOTHING
       RETURNING id`,
      [lead.name, lead.mobile, lead.city, lead.serviceId, lead.description]
    );
    if (!rows.length) return null; // duplicate
    return { leadId: rows[0].id, ...(await allocateLead(client, rows[0].id, lead.serviceId)) };
  });
  if (result) await notifySafely(result.assignmentIds);
  return result;
}

export async function retryPendingLeads() {
  const { rows } = await query("SELECT id FROM leads WHERE status = 'PENDING' ORDER BY id");
  let allocated = 0;
  for (const { id } of rows) {
    const result = await transaction(async (client) => {
      // Re-check under a lock so two retries cannot assign the same lead.
      const { rows: [lead] } = await client.query(
        "SELECT service_id FROM leads WHERE id = $1 AND status = 'PENDING' FOR UPDATE",
        [id]
      );
      return lead ? allocateLead(client, id, lead.service_id) : null;
    });
    if (result?.status === 'ALLOCATED') {
      allocated += 1;
      await notifySafely(result.assignmentIds);
    }
  }
  return { checked: rows.length, allocated, stillPending: rows.length - allocated };
}

async function notifySafely(assignmentIds) {
  try {
    await sendNotifications(assignmentIds);
  } catch (error) {
    console.error('Notification error; it stays PENDING for retry', error);
  }
}
