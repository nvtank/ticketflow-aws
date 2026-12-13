import type * as SeedConcertsModule from '../src/discovery/seed-concerts';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { canSeedConcerts } =
  require('../dist/discovery/seed-concerts.js') as typeof SeedConcertsModule;

const awsDemoUrl =
  'postgresql://tixflow:placeholder@tixflow72.c9akciq32apm.ap-southeast-1.rds.amazonaws.com:5432/tickets?sslmode=verify-full&sslrootcert=/opt/rds.pem';

describe('Concert catalog seed environment guard', () => {
  it.each([
    ['development', 'postgresql://tixflow:placeholder@localhost:5432/tixflow'],
    ['test', 'postgresql://tixflow:placeholder@localhost:5432/tixflow'],
    ['development', 'postgresql://tixflow:placeholder@127.0.0.1:55433/tixflow'],
    ['test', 'postgresql://tixflow:placeholder@[::1]:5432/tixflow'],
  ])('preserves local guard for NODE_ENV=%s and %s', (NODE_ENV, DATABASE_URL) => {
    expect(canSeedConcerts({ NODE_ENV, DATABASE_URL })).toBe(true);
  });

  it('rejects local database when NODE_ENV is production or unset', () => {
    expect(
      canSeedConcerts({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://tixflow:placeholder@localhost:5432/tixflow',
      }),
    ).toBe(false);
    expect(
      canSeedConcerts({
        DATABASE_URL: 'postgresql://tixflow:placeholder@localhost:5432/tixflow',
      }),
    ).toBe(false);
  });

  it('allows explicitly opted-in AWS demo RDS in Singapore under test mode', () => {
    expect(
      canSeedConcerts({
        NODE_ENV: 'test',
        TIXFLOW_AWS_DEMO_SEED: '1',
        DATABASE_URL: awsDemoUrl,
      }),
    ).toBe(true);
    expect(
      canSeedConcerts({
        NODE_ENV: 'test',
        TIXFLOW_AWS_DEMO_SEED: '1',
        DATABASE_URL: awsDemoUrl.replace('tixflow72.', 'TIXFLOW72.'),
      }),
    ).toBe(true);
  });

  it('rejects AWS demo RDS without TIXFLOW_AWS_DEMO_SEED=1 or without test mode', () => {
    expect(canSeedConcerts({ NODE_ENV: 'test', DATABASE_URL: awsDemoUrl })).toBe(false);
    expect(
      canSeedConcerts({ NODE_ENV: 'test', TIXFLOW_AWS_DEMO_SEED: '0', DATABASE_URL: awsDemoUrl }),
    ).toBe(false);
    expect(
      canSeedConcerts({
        NODE_ENV: 'test',
        TIXFLOW_AWS_DEMO_SEED: 'true',
        DATABASE_URL: awsDemoUrl,
      }),
    ).toBe(false);
    expect(
      canSeedConcerts({
        NODE_ENV: 'production',
        TIXFLOW_AWS_DEMO_SEED: '1',
        DATABASE_URL: awsDemoUrl,
      }),
    ).toBe(false);
    expect(
      canSeedConcerts({
        NODE_ENV: 'development',
        TIXFLOW_AWS_DEMO_SEED: '1',
        DATABASE_URL: awsDemoUrl,
      }),
    ).toBe(false);
  });

  it.each([
    'postgresql://tixflow:placeholder@otherdb.c9akciq32apm.ap-southeast-1.rds.amazonaws.com:5432/tickets',
    'postgresql://tixflow:placeholder@tixflow72-prod.c9akciq32apm.ap-southeast-1.rds.amazonaws.com:5432/tickets',
    'postgresql://tixflow:placeholder@tixflow72.c9akciq32apm.us-east-1.rds.amazonaws.com:5432/tickets',
    'postgresql://tixflow:placeholder@evil.tixflow72.c9akciq32apm.ap-southeast-1.rds.amazonaws.com:5432/tickets',
    'postgresql://tixflow:placeholder@tixflow72.c9akciq32apm.ap-southeast-1.rds.amazonaws.com.evil.com:5432/tickets',
    'postgresql://tixflow:placeholder@tixflow72.a.b.ap-southeast-1.rds.amazonaws.com:5432/tickets',
    'postgresql://tixflow:placeholder@10.0.40.12:5432/tickets',
    'not-a-valid-url',
    '',
  ])('rejects non-matching or malformed RDS host %j even when opted in', (DATABASE_URL) => {
    expect(
      canSeedConcerts({
        NODE_ENV: 'test',
        TIXFLOW_AWS_DEMO_SEED: '1',
        DATABASE_URL,
      }),
    ).toBe(false);
  });
});
