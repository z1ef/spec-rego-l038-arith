// L038-arith: the text of a computed 64-bit float, OPA's Number text for it (arith/float.js makes the
// floats). An integer value prints as its digits; any other value as the shortest decimal that reads
// back to the same float, in Go's %g form: scientific when the decimal exponent is below -4 or at least
// 6, fixed otherwise, the exponent signed and at least two digits. Zero prints "0", or "-0" when its
// sign survived (0 / -1).

const bitLen = (x) => x.toString(2).length;

// The exact rational of a float's value: {p, q} with value p/q, p >= 0.
function rationalOf(f) {
  if (f.exp >= 0n) return { p: f.mant << f.exp, q: 1n };
  return { p: f.mant, q: 1n << -f.exp };
}

// Sign of p/q - r/s for positive rationals.
function cmpRat(p, q, r, s) {
  const lhs = p * s;
  const rhs = r * q;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}

// The shortest decimal digits of a nonzero float: {digits, dp} with value 0.digits * 10^dp, the fewest
// digits whose decimal reads back (64-bit, ties to even) to this float; of two equally short and equally
// close, the one whose last digit is even, as Go's shortest conversion chooses.
function shortestDigits(f) {
  const { p, q } = rationalOf(f);
  // Rounding interval: half an ulp either side, as Go's big.Float shortest conversion takes it (the
  // interval is symmetric even where the float below is half an ulp away, at a power of two). A
  // midpoint itself reads back to f exactly when f's mantissa is even.
  const ulp = 1n << (f.exp >= 0n ? f.exp : 0n);
  const ulpDen = f.exp >= 0n ? 1n : 1n << -f.exp;
  const lowUlpNum = ulp * 2n;
  // lo = v - lowUlp/4 in units where ulp = ulp/ulpDen: lo = (4p*ulpDen - lowUlpNum*q) / (4q*ulpDen)
  const loP = 4n * p * ulpDen - lowUlpNum * q;
  const loQ = 4n * q * ulpDen;
  const hiP = 2n * p * ulpDen + ulp * q;
  const hiQ = 2n * q * ulpDen;
  const even = (f.mant & 1n) === 0n;
  const inInterval = (dp_, dq) => {
    const cl = cmpRat(dp_, dq, loP, loQ);
    const ch = cmpRat(dp_, dq, hiP, hiQ);
    return (cl > 0 || (cl === 0 && even)) && (ch < 0 || (ch === 0 && even));
  };
  // Decimal point position: 10^(dp-1) <= v < 10^dp.
  let dp = Math.floor((bitLen(p) - bitLen(q)) * 0.30103) + 1;
  const cmpPow10 = (k) => {
    // sign of v - 10^k
    if (k >= 0) return cmpRat(p, q, 10n ** BigInt(k), 1n);
    return cmpRat(p, q, 1n, 10n ** BigInt(-k));
  };
  while (cmpPow10(dp - 1) < 0) dp -= 1;
  while (cmpPow10(dp) >= 0) dp += 1;
  for (let len = 1; len <= 25; len++) {
    // Candidates: L-digit decimals D * 10^(dp-len) near v.
    const shift = dp - len;
    let scaledP;
    let scaledQ;
    if (shift >= 0) {
      scaledP = p;
      scaledQ = q * 10n ** BigInt(shift);
    } else {
      scaledP = p * 10n ** BigInt(-shift);
      scaledQ = q;
    }
    const floor = scaledP / scaledQ;
    const rem = scaledP - floor * scaledQ;
    const cands = [];
    for (const d of [floor, floor + 1n]) {
      if (d === 0n) continue;
      let dp_ = d;
      let dq = 1n;
      if (shift >= 0) dp_ = d * 10n ** BigInt(shift);
      else dq = 10n ** BigInt(-shift);
      if (inInterval(dp_, dq)) cands.push(d);
    }
    if (cands.length === 0) continue;
    // Closest to v; ties to an even last digit.
    let best = cands[0];
    for (const d of cands.slice(1)) {
      // |d - scaled| vs |best - scaled|, scaled = floor + rem/scaledQ
      const dist = (x) => {
        const diff = (x - floor) * scaledQ - rem;
        return diff < 0n ? -diff : diff;
      };
      const dd = dist(d);
      const db = dist(best);
      if (dd < db || (dd === db && (d & 1n) === 0n && (best & 1n) === 1n)) best = d;
    }
    let digits = best.toString();
    let outDp = dp;
    if (digits.length > len) {
      // Rounded up to 10^len: digits "1", point one place further.
      digits = '1';
      outDp = dp + 1;
    }
    digits = digits.replace(/0+$/, '') || '0';
    return { digits, dp: outDp };
  }
  throw new Error('unreachable: no shortest digits');
}

/** The text of a computed float, OPA's Number text for it. */
export function floatText(f) {
  if (f.mant === 0n) return f.neg ? '-0' : '0';
  const { digits, dp } = shortestDigits(f);
  const sign = f.neg ? '-' : '';
  if (dp >= digits.length) return sign + digits + '0'.repeat(dp - digits.length);
  const exp10 = dp - 1;
  if (exp10 < -4 || exp10 >= 6) {
    const mant = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    const expText = String(Math.abs(exp10)).padStart(2, '0');
    return `${sign}${mant}e${exp10 < 0 ? '-' : '+'}${expText}`;
  }
  if (dp > 0) return `${sign}${digits.slice(0, dp)}.${digits.slice(dp)}`;
  return `${sign}0.${'0'.repeat(-dp)}${digits}`;
}
