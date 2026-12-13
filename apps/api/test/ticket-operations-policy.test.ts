import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type * as Credential from '../src/tickets/ticket-credential';
import type * as Reports from '../src/operations/attendance-report.service';
const require = createRequire(import.meta.url);
const { ticketCredentialV2, verifyCredentialV2, validQrBucket, QR_PERIOD_MS } =
  require('../dist/tickets/ticket-credential.js') as typeof Credential;
const { csvCell } = require('../dist/operations/attendance-report.service.js') as typeof Reports;
const key = 'test-key-for-ticket-operations-with-64-characters-2026';
describe('Ticket security and report export', () => {
  it('binds the credential to ticket, revision and time period', () => {
    const id = randomUUID(),
      signed = ticketCredentialV2(id, 4, key, 600);
    expect(verifyCredentialV2(signed, key)).toEqual({ id, revision: 4, bucket: 600 });
    for (const changed of [
      signed.replace('.4.', '.5.'),
      signed.replace('.600.', '.601.'),
      signed.replace(id, randomUUID()),
    ])
      expect(verifyCredentialV2(changed, key)).toBeNull();
    expect(verifyCredentialV2(signed, 'different-key')).toBeNull();
  });
  it('accepts only current/previous periods for dynamic QR and only period zero for static QR', () => {
    const now = new Date(600 * QR_PERIOD_MS);
    expect(validQrBucket(600, true, now)).toBe(true);
    expect(validQrBucket(599, true, now)).toBe(true);
    for (const bucket of [0, 598, 601]) expect(validQrBucket(bucket, true, now)).toBe(false);
    expect(validQrBucket(0, false, now)).toBe(true);
    expect(validQrBucket(600, false, now)).toBe(false);
  });
  it.each([
    'tf2.bad.1.0.' + 'a'.repeat(43),
    'tf2.' + randomUUID() + '.0.0.' + 'a'.repeat(43),
    'tf2.' + randomUUID() + '.01.0.' + 'a'.repeat(43),
    'tf2.' + randomUUID() + '.1.-1.' + 'a'.repeat(43),
  ])('rejects malformed credential %s', (value) => {
    expect(verifyCredentialV2(value, key)).toBeNull();
  });
  it.each(['=SUM(1,2)', ' +1', '-2', '@cmd', '\t=HYPERLINK("x")', '\nhello'])(
    'neutralizes spreadsheet formulas in %s',
    (value) => {
      expect(csvCell(value)).toContain('"\'');
    },
  );
  it('quotes commas, double quotes, Unicode and empty values', () => {
    expect(csvCell('Nguyễn, "A"')).toBe('"Nguyễn, ""A"""');
    expect(csvCell(null)).toBe('""');
  });
});
