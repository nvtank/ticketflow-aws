// Provision outside Terraform so the channel credentials never enter plan/state.
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';

const config = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
const keys = ['PAYOS_CLIENT_ID', 'PAYOS_API_KEY', 'PAYOS_CHECKSUM_KEY'];
function aws(args, payload) {
  const dir = mkdtempSync('/dev/shm/tix-');
  const file = dir + '/parameter.json';
  let result;
  try {
    if (payload) {
      writeFileSync(file, JSON.stringify(payload), { mode: 0o600 });
      args.push('--cli-input-json', 'file://' + file);
    }
    result = spawnSync('aws', [...args, '--region', 'ap-southeast-1', '--output', 'json'], {
      encoding: 'utf8',
    });
  } finally {
    if (payload) unlinkSync(file);
    rmdirSync(dir);
  }
  if (result.status !== 0) throw new Error('AWS call failed: ' + args.slice(0, 2).join(' '));
  return JSON.parse(result.stdout);
}
if (!process.env.EXPECTED_ACCOUNT ||
    aws(['sts', 'get-caller-identity']).Account !== process.env.EXPECTED_ACCOUNT)
  throw new Error('Wrong AWS account');
if (keys.some((key) => !config[key]?.trim())) throw new Error('Missing channel keys');
for (const key of keys) {
  const { Version } = aws(['ssm', 'put-parameter'], {
    Name: '/tixflow72/' + key,
    Type: 'SecureString',
    Value: config[key],
    Overwrite: process.argv.includes('--rotate'),
  });
  console.log(key, 'version', Version);
}
