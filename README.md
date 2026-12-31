# au-ato-tpar-validator

Zero-dependency MIT JavaScript **Australian 11-digit ABN Modulus-89 checksum validator**, GST 1/11th ratio auditor, and **ATO 628-byte fixed-width `TPAR.C01`** electronic lodgement record builder.

- **Live 100% Browser-Local Tool (`CSP: connect-src 'none'`, zero file upload)**: https://au-ato-tpar-generator.applecore-mcp.workers.dev/
- **License**: MIT (`v1.0.0`, zero external dependencies, Node 20+)

## What It Checks

- Official **ATO 11-digit ABN Modulus-89** algorithm: subtract `1` from digit 1, multiply by weights `[10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19]`, verify `sum % 89 === 0`
- Australian **BSB (`NNN-NNN`)** format & missing-ABN **47% withholding** trap detection
- **GST 1/11th** deviation warnings on contractor gross payments
- Exact **628-byte** fixed-width `TPAR.C01` electronic record generation (ATO permanently discontinued paper TPAR lodgements after 28 August 2025)

## Quick Start

```js
import { validateAustralianAbn, evaluateTparBatch, buildTparC01Stream } from './src/engine.js';

console.log(validateAustralianAbn('51824753556')); // { valid: true, ... }
console.log(validateAustralianAbn('12345678901')); // { valid: false, reason: 'ABN_MOD89_FAIL' }
```

## Run Tests

```bash
npm test
```

## Scope & Honest Boundaries

- Offline format validator and `TPAR.C01` generator only; does not act as a registered BAS/Tax Agent and does not connect to the ABR live lookup API or ATO SBR directly. Validate your generated file in ATO Online Services for Business File Transfer before the 28 August deadline.

## Homebrew Install for macOS / Linux (v1.1.0)

```bash
brew tap applecore2002-sketch/tools
brew install applecore2002-sketch/tools/au-ato-tpar-validator
au-ato-tpar-check --abn 51824753556
```
