import { createPayment } from '@/lib/payments';

// Only creates a PENDING payment. Activation happens in the signed webhook.
export async function POST(request) {
  const body = await request.json().catch(() => null);
  const providerId = Number(body?.providerId);
  if (!Number.isInteger(providerId) || providerId < 1 || providerId > 8) {
    return Response.json({ error: 'providerId must be 1 to 8' }, { status: 400 });
  }
  return Response.json(await createPayment(providerId), { status: 201 });
}
