/**
 * G-08 Australia ATO TPAR (Taxable Payments Annual Report / TPAR.C01) Core Engine — Zero Dependencies
 *
 * - Official Australian 11-digit ABN Modulus-89 weighted checksum (subtract 1 from digit 1; weights [10,1,3,5,7,9,11,13,15,17,19]; sum % 89 === 0)
 * - Australian BSB (NNN-NNN) format validation & GST 1/11th anomaly audit (10% GST)
 * - Multi-payment aggregation per contractor ABN for Australian Financial Year (1 July -> 30 June; annual deadline 28 August)
 * - Fixed-width ATO TPAR.C01 record builder (628-char IDENTREGISTER1/2/3, IDENTITY, SOFTWARE, PAYER, PAYEE, FILE-TOTAL)
 */

const ABN_WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];

export function validateAustralianAbn(raw) {
  const digits = String(raw || '').replace(/[\s-]+/g, '').trim();
  if (!digits) return { valid: false, normalized: '', reason: 'MISSING_ABN' };
  if (!/^\d{11}$/.test(digits)) return { valid: false, normalized: digits, reason: 'ABN_NOT_11_DIGITS' };
  let sum = (Number(digits[0]) - 1) * ABN_WEIGHTS[0];
  for (let i = 1; i < 11; i++) sum += Number(digits[i]) * ABN_WEIGHTS[i];
  if (sum % 89 !== 0) return { valid: false, normalized: digits, reason: 'ABN_MOD89_FAIL' };
  return { valid: true, normalized: digits, reason: 'OK' };
}

export function validateBsb(raw) {
  const digits = String(raw || '').replace(/[\s-]+/g, '').trim();
  if (!digits) return { present: false, valid: true, normalized: '' };
  const ok = /^\d{6}$/.test(digits);
  return { present: true, valid: ok, normalized: ok ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits };
}

export function parseAudCents(raw) {
  const s = String(raw ?? '').trim().replace(/[A$,\sAUD]/gi, '');
  if (!s) return 0;
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function formatAud(cents) {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  return `${neg ? '-' : ''}A$${Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(abs % 100).padStart(2, '0')}`;
}

function padR(v, n) { const s = String(v ?? '').replace(/[^\x20-\x7E]/g, ' '); return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length); }
function padL(v, n, c = '0') { const s = String(v ?? '').replace(/[^\x20-\x7E]/g, '0'); return s.length >= n ? s.slice(s.length - n) : c.repeat(n - s.length) + s; }

export function parseCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { headers: [], records: [] };
  const split = (ln) => {
    const out = []; let f = '', q = false;
    for (let i = 0; i < ln.length; i++) {
      const ch = ln[i];
      if (q) { if (ch === '"' && ln[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { out.push(f.trim()); f = ''; }
      else f += ch;
    }
    out.push(f.trim());
    return out;
  };
  const headers = split(lines[0]);
  return {
    headers,
    records: lines.slice(1).map((ln, idx) => {
      const cells = split(ln);
      const o = { __line: idx + 2 };
      headers.forEach((h, i) => { o[h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')] = cells[i] ?? ''; });
      return o;
    }),
  };
}

export function evaluateTparBatch(csvText, payer = {}) {
  const payerInfo = {
    name: String(payer.name || 'Southern Cross Builders Pty Ltd').trim(),
    abn: String(payer.abn || '51824753556').replace(/\D/g, ''),
    fyEndYear: Number(payer.fyEndYear || 2027),
    address: String(payer.address || '88 George St').trim(),
    suburb: String(payer.suburb || 'SYDNEY').trim().toUpperCase(),
    state: String(payer.state || 'NSW').trim().toUpperCase(),
    postcode: String(payer.postcode || '2000').replace(/\D/g, '').slice(0, 4),
    contactName: String(payer.contactName || 'Accounts Payable').trim(),
    contactPhone: String(payer.contactPhone || '0290001234').replace(/\D/g, ''),
  };
  const payerAbnCheck = validateAustralianAbn(payerInfo.abn);

  const { records } = parseCsv(csvText);
  const payeeMap = new Map();
  const quarantined = [];

  for (const r of records) {
    const issues = [];
    const name = String(r.payee_name || r.contractor_name || r.name || '').trim();
    if (!name) issues.push({ code: 'TPAR-NAME', message: 'Missing contractor/payee name' });

    const abnRaw = String(r.abn || r.payee_abn || '').trim();
    const abnCheck = validateAustralianAbn(abnRaw);
    const noAbnWithheld = parseAudCents(r.tax_withheld_no_abn || r.withheld || '0');
    if (abnRaw && !abnCheck.valid) {
      issues.push({ code: abnCheck.reason, message: `Invalid Australian 11-digit ABN "${abnRaw}" (ATO Mod-89 check failed)` });
    }
    if (!abnRaw && (!noAbnWithheld || noAbnWithheld <= 0)) {
      issues.push({ code: 'TPAR-NO-ABN-NO-WITHHOLDING', message: 'Missing contractor ABN without 47% No-ABN tax withholding recorded' });
    }

    const grossCents = parseAudCents(r.gross_paid_incl_gst || r.gross_amount || r.gross || '');
    const gstCents = parseAudCents(r.gst_included || r.gst_amount || r.gst || '0');
    if (grossCents === null || grossCents <= 0) issues.push({ code: 'TPAR-GROSS', message: `Gross paid must be > $0 (got "${r.gross_paid_incl_gst || r.gross}")` });
    if (gstCents === null || gstCents < 0) issues.push({ code: 'TPAR-GST-NEG', message: `GST cannot be negative (got "${r.gst_included || r.gst}")` });
    if (grossCents > 0 && gstCents > Math.round(grossCents / 10) + 5) {
      issues.push({ code: 'TPAR-GST-OVER-10PCT', message: `GST (${formatAud(gstCents)}) exceeds maximum 1/11th of GST-inclusive gross (${formatAud(grossCents)})` });
    }

    const bsbCheck = validateBsb(r.bsb || '');
    if (bsbCheck.present && !bsbCheck.valid) {
      issues.push({ code: 'TPAR-BSB', message: `Invalid Australian BSB "${r.bsb}" (expected 6 digits NNN-NNN)` });
    }

    if (issues.length > 0) {
      quarantined.push({ lineNo: r.__line, name, abn: abnRaw, rawGross: r.gross_paid_incl_gst || r.gross, issues });
      continue;
    }

    const key = abnCheck.valid ? abnCheck.normalized : `NOABN-${name.toLowerCase()}`;
    if (!payeeMap.has(key)) {
      payeeMap.set(key, {
        payeeName: name,
        abn: abnCheck.valid ? abnCheck.normalized : '00000000000',
        hasAbn: abnCheck.valid,
        bsb: bsbCheck.normalized,
        account: String(r.bank_account || r.account || '').trim(),
        address: String(r.address || '').trim(),
        suburb: String(r.suburb || 'SYDNEY').trim().toUpperCase(),
        state: String(r.state || 'NSW').trim().toUpperCase(),
        postcode: String(r.postcode || '2000').replace(/\D/g, '').slice(0, 4),
        grantOrStatementBySupplier: String(r.statement_by_supplier || 'N').trim().toUpperCase() === 'Y' ? 'Y' : 'N',
        paymentCount: 0,
        grossCents: 0,
        gstCents: 0,
        withheldCents: 0,
        gstDeviationWarning: false,
      });
    }
    const p = payeeMap.get(key);
    p.paymentCount += 1;
    p.grossCents += grossCents;
    p.gstCents += gstCents;
    p.withheldCents += noAbnWithheld > 0 ? noAbnWithheld : 0;
  }

  const payees = Array.from(payeeMap.values()).map((p) => {
    const expected11th = Math.round(p.grossCents / 11);
    const gstDeviationWarning = p.gstCents > 0 && Math.abs(p.gstCents - expected11th) > Math.max(100, Math.round(p.grossCents * 0.015));
    return {
      ...p,
      gstDeviationWarning,
      grossWholeAud: Math.round(p.grossCents / 100),
      gstWholeAud: Math.round(p.gstCents / 100),
      withheldWholeAud: Math.round(p.withheldCents / 100),
    };
  }).sort((a, b) => a.payeeName.localeCompare(b.payeeName));

  const totals = payees.reduce((acc, p) => {
    acc.grossCents += p.grossCents;
    acc.gstCents += p.gstCents;
    acc.withheldCents += p.withheldCents;
    return acc;
  }, { grossCents: 0, gstCents: 0, withheldCents: 0 });

  return { payer: payerInfo, payerAbnCheck, rowCount: records.length, validPayeeCount: payees.length, failCount: quarantined.length, payees, quarantined, totals };
}

/**
 * Build ATO fixed-width TPAR.C01 record stream (628-byte standard records: IDENTREGISTER1/2/3, IDENTITY, SOFTWARE, PAYER, PAYEE..., FILE-TOTAL).
 */
export function buildTparC01Stream(payees, payer, runType = 'P') {
  const REC_LEN = 628;
  const lines = [];
  const pushRec = (body) => lines.push(padR(padL(REC_LEN, 3) + body, REC_LEN));
  const ddmm = `3006${payer.fyEndYear}`;

  pushRec(padR('IDENTREGISTER1', 14) + padL(payer.abn, 11) + (runType === 'T' ? 'T' : 'P') + ddmm + 'P' + 'A' + 'M' + padR('FPA010.0', 10));
  pushRec(padR('IDENTREGISTER2', 14) + padR(payer.name, 200) + padR(payer.contactName, 38) + padR(payer.contactPhone, 15));
  pushRec(padR('IDENTREGISTER3', 14) + padR(payer.address, 38) + padR('', 38) + padR(payer.suburb, 27) + padR(payer.state, 3) + padL(payer.postcode, 4));
  pushRec(padR('IDENTITY', 8) + padL(payer.abn, 11) + padL('001', 3) + padL(payer.fyEndYear, 4) + padR(payer.name, 200) + padR(payer.address, 38) + padR('', 38) + padR(payer.suburb, 27) + padR(payer.state, 3) + padL(payer.postcode, 4));
  pushRec(padR('SOFTWARE', 8) + padR('COMMERCIAL LocaFact AU-TPAR-Local v1.0.0', 80));

  for (const p of payees) {
    pushRec(
      padR('DPA', 3) +
      padL(p.abn, 11) +
      padR(p.payeeName, 76) +
      padR(p.address, 38) +
      padR(p.suburb, 27) +
      padR(p.state, 3) +
      padL(p.postcode, 4) +
      padL(p.grossWholeAud, 11) +
      padL(p.gstWholeAud, 11) +
      padL(p.withheldWholeAud, 11) +
      padR(p.bsb.replace('-', ''), 6) +
      padR(p.account, 9) +
      'N' + p.grantOrStatementBySupplier
    );
  }

  const totalRecords = lines.length + 1;
  pushRec(padR('FILE-TOTAL', 10) + padL(totalRecords, 8));

  return {
    text: lines.join('\r\n') + '\r\n',
    recordCount: lines.length,
    allLinesExact628: lines.every((l) => l.length === REC_LEN),
    payeeCount: payees.length,
  };
}
