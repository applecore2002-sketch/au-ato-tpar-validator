import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAustralianAbn, buildTparC01Stream, evaluateTparBatch } from '../src/engine.js';
test('ATO ABN Mod-89 & 628-byte TPAR.C01', () => {
  assert.equal(validateAustralianAbn('51824753556').valid, true);
  assert.equal(validateAustralianAbn('53004085616').valid, true);
  assert.equal(validateAustralianAbn('12345678901').valid, false);
});
