import { createHmac, timingSafeEqual } from 'node:crypto';

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function sign(rawBody) {
  if (!process.env.WEBHOOK_SECRET) throw new Error('WEBHOOK_SECRET is not set');
  return createHmac('sha256', process.env.WEBHOOK_SECRET).update(rawBody).digest('hex');
}

export const verifySignature = (rawBody, signature) => safeEqual(sign(rawBody), signature ?? '');

export function isAdmin(request) {
  const password = process.env.ADMIN_PASSWORD;
  return Boolean(password) && safeEqual(request.headers.get('x-admin-password') ?? '', password);
}
