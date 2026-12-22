import { handleWebhook } from '@/lib/payments';

export async function POST(request) {
  const rawBody = await request.text();
  const { code, body } = await handleWebhook(rawBody, request.headers.get('x-webhook-signature'));
  return Response.json(body, { status: code });
}
