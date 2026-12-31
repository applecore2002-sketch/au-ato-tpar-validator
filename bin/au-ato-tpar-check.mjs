#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { validateAustralianAbn, evaluateTparBatch } from '../src/engine.js';

const args = process.argv.slice(2);
if (!args.length || args.includes('--help')) {
  console.log('Usage:\n  au-ato-tpar-check --abn 51824753556\n  au-ato-tpar-check --csv contractors.csv');
  process.exit(args.includes('--help') ? 0 : 1);
}
const abnIdx = args.indexOf('--abn');
if (abnIdx >= 0 && args[abnIdx + 1]) {
  const r = validateAustralianAbn(args[abnIdx + 1]);
  console.log(JSON.stringify(r));
  process.exit(r.valid ? 0 : 1);
}
const csvIdx = args.indexOf('--csv');
if (csvIdx >= 0 && args[csvIdx + 1]) {
  const res = evaluateTparBatch(fs.readFileSync(path.resolve(args[csvIdx + 1]), 'utf8'), {});
  console.log(`ATO_TPAR_CHECK valid_payees=${res.validPayeeCount} quarantined=${res.failCount}`);
  process.exit(res.failCount > 0 ? 1 : 0);
}
process.exit(1);
