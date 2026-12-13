import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Environment } from '../config/environment';
export function ticketKey(env: Environment) {
  return (
    env.TICKET_SIGNING_KEY ??
    createHmac('sha256', env.JWT_SECRET).update('tixflow-ticket-key-v1').digest('hex')
  );
}
export function ticketCredential(id: string, key: string) {
  return `tf1.${id}.${createHmac('sha256', key)
    .update('tixflow:ticket:v1:' + id)
    .digest('base64url')}`;
}
export const credentialHash = (credential: string) =>
  createHash('sha256').update(credential).digest('hex');
export function verifyTicketCredential(value: string, key: string): string | null {
  const parts = value.split('.');
  if (
    parts.length !== 3 ||
    parts[0] !== 'tf1' ||
    !z.uuid().safeParse(parts[1]).success ||
    !/^[A-Za-z0-9_-]{43}$/.test(parts[2]!)
  )
    return null;
  const expected = Buffer.from(ticketCredential(parts[1]!, key));
  const actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? parts[1]! : null;
}

export const QR_PERIOD_MS = 30_000;
export function ticketCredentialV2(id: string, revision: number, key: string, bucket = 0) {
  const payload = `tf2.${id}.${revision}.${bucket}`;
  return `${payload}.${createHmac('sha256', key).update(payload).digest('base64url')}`;
}
export function verifyCredentialV2(value: string, key: string) {
  const parts = value.split('.');
  if (
    parts.length !== 5 ||
    parts[0] !== 'tf2' ||
    !z.uuid().safeParse(parts[1]).success ||
    !/^[1-9][0-9]{0,8}$/.test(parts[2]!) ||
    !/^(0|[1-9][0-9]{0,11})$/.test(parts[3]!) ||
    !/^[A-Za-z0-9_-]{43}$/.test(parts[4]!)
  )
    return null;
  const revision = Number(parts[2]),
    bucket = Number(parts[3]);
  const expected = Buffer.from(ticketCredentialV2(parts[1]!, revision, key, bucket));
  const actual = Buffer.from(value);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return { id: parts[1]!, revision, bucket };
}
export function validQrBucket(bucket: number, dynamic: boolean, now: Date) {
  if (!dynamic) return bucket === 0;
  const current = Math.floor(now.getTime() / QR_PERIOD_MS);
  // Previous period gives users time to present a code during the refresh boundary.
  return bucket > 0 && (bucket === current || bucket === current - 1);
}
