// L038-arith: the 64-bit binary floats OPA's arithmetic computes in (topdown/arithmetic.go over
// math/big.Float at 64-bit precision): a RegoNumber read at that precision, and add, multiply and divide
// rounded to it, nearest with ties to even. A float is {neg, mant, exp}: value mant * 2^exp with mant in
// [2^63, 2^64), or mant 0 for zero, whose sign neg keeps (0 / -1 is -0). The text of a float is
// arith/text.js's; the integer path and the builtins are arith.js's.

import { decimalOf } from '../../core/number.js';

const PREC = 64n;
const MANT_MAX = (1n << PREC) - 1n;

export function floatOf(neg, mant, exp) {
  return Object.freeze({ neg, mant, exp });
}

const bitLen = (x) => x.toString(2).length;

// Round the exact value (mant + frac) * 2^exp, mant a positive bigint and frac in [0, 1) given as
// num/den, to a 64-bit float: nearest, ties to even.
function roundFloat(neg, mant, exp, fracNum = 0n, fracDen = 1n) {
  if (mant === 0n && fracNum === 0n) return floatOf(neg, 0n, 0n);
  let m = mant;
  let e = exp;
  let fn = fracNum;
  let fd = fracDen;
  const len = BigInt(bitLen(m));
  if (len < PREC) {
    const shift = PREC - len;
    m <<= shift;
    e -= shift;
    fn <<= shift;
    // fn/fd may now reach past 1: fold whole units into m.
    const whole = fn / fd;
    m += whole;
    fn -= whole * fd;
    if (m > MANT_MAX) {
      // The fold carried past 64 bits: one more rounding step below handles it.
      fn += (m & 1n) * fd;
      m >>= 1n;
      e += 1n;
      fd *= 2n;
    }
  } else if (len > PREC) {
    const shift = len - PREC;
    const dropped = m & ((1n << shift) - 1n);
    m >>= shift;
    e += shift;
    fn += dropped * fd;
    fd <<= shift;
  }
  // m has 64 bits; round by the fraction fn/fd against 1/2.
  const twice = fn * 2n;
  if (twice > fd || (twice === fd && (m & 1n) === 1n)) {
    m += 1n;
    if (m > MANT_MAX) {
      m >>= 1n;
      e += 1n;
    }
  }
  return floatOf(neg, m, e);
}

// The 64-bit float nearest the positive rational p/q (p, q positive bigints), with sign neg.
function floatFromRational(neg, p, q) {
  if (p === 0n) return floatOf(neg, 0n, 0n);
  // Binary exponent: value in [2^e, 2^(e+1)) gives mant in [2^63, 2^64) at exp e-63.
  let e = BigInt(bitLen(p) - bitLen(q));
  // Compare p/q with 2^e and 2^(e+1) to fix e.
  const cmpPow = (k) => {
    // sign of p/q - 2^k
    if (k >= 0n) {
      const rhs = q << k;
      return p < rhs ? -1 : p > rhs ? 1 : 0;
    }
    const lhs = p << -k;
    return lhs < q ? -1 : lhs > q ? 1 : 0;
  };
  while (cmpPow(e) < 0) e -= 1n;
  while (cmpPow(e + 1n) >= 0) e += 1n;
  // mant = floor(p/q * 2^(63-e)) with remainder for rounding.
  const shift = 63n - e;
  let numr;
  let denr;
  if (shift >= 0n) {
    numr = p << shift;
    denr = q;
  } else {
    numr = p;
    denr = q << -shift;
  }
  const mant = numr / denr;
  const rem = numr - mant * denr;
  return roundFloat(neg, mant, e - 63n, rem, denr);
}

// 5^k for k >= 0 as {mant, exp, sticky}: 5^k = (mant + f) * 2^exp with 0 <= f < 1, f > 0 iff sticky, mant
// kept near 200 bits so a huge k stays cheap. Exact when k is small.
function pow5(k) {
  let mant = 1n;
  let exp = 0n;
  let sticky = false;
  let rest = k;
  const step = 5n ** 100n;
  while (rest >= 100n) {
    mant *= step;
    rest -= 100n;
    const len = BigInt(bitLen(mant));
    if (len > 220n) {
      const drop = len - 200n;
      if ((mant & ((1n << drop) - 1n)) !== 0n) sticky = true;
      mant >>= drop;
      exp += drop;
    }
  }
  if (rest > 0n) mant *= 5n ** rest;
  return { mant, exp, sticky };
}

/** The 64-bit float a RegoNumber reads as: its exact decimal value rounded to 64 bits. */
export function floatOfNumber(n) {
  const d = decimalOf(n);
  if (d.sign === 0) return floatOf(n.text.startsWith('-'), 0n, 0n);
  const neg = d.sign < 0;
  const digits = BigInt(d.digits);
  const k = d.exp - BigInt(d.digits.length); // value = digits * 10^k
  if (k >= 0n) {
    // digits * 5^k * 2^k
    const p5 = pow5(k);
    return roundFloat(neg, digits * p5.mant, p5.exp + k, p5.sticky ? 1n : 0n, 2n);
  }
  // digits / (5^-k * 2^-k): exact while 5^-k is a manageable bigint.
  if (-k <= 3000n) return floatFromRational(neg, digits, 5n ** -k << -k);
  const p5 = pow5(-k);
  // Denominator 5^-k is (mant + f) * 2^exp with f in (0,1): value = digits / ((mant+f) * 2^(exp-k)).
  // Compute with the denominator scaled up by 2^80; the f term moves the value by under 2^-200 relative.
  const scale = 80n;
  const den = p5.mant << scale;
  return floatFromRational(neg, digits << (scale - p5.exp), den);
}

/** a + b at 64-bit precision. */
export function addFloat(a, b) {
  if (a.mant === 0n && b.mant === 0n) return floatOf(a.neg && b.neg, 0n, 0n);
  if (a.mant === 0n) return b;
  if (b.mant === 0n) return a;
  const e = a.exp < b.exp ? a.exp : b.exp;
  const am = a.mant << (a.exp - e);
  const bm = b.mant << (b.exp - e);
  if (a.neg === b.neg) return roundFloat(a.neg, am + bm, e);
  if (am === bm) return floatOf(false, 0n, 0n);
  const neg = am > bm ? a.neg : b.neg;
  const diff = am > bm ? am - bm : bm - am;
  return roundFloat(neg, diff, e);
}

/** a * b at 64-bit precision. */
export function mulFloat(a, b) {
  const neg = a.neg !== b.neg;
  if (a.mant === 0n || b.mant === 0n) return floatOf(neg, 0n, 0n);
  return roundFloat(neg, a.mant * b.mant, a.exp + b.exp);
}

/** a / b at 64-bit precision; b is not zero (arith.js refuses it first). */
export function divFloat(a, b) {
  const neg = a.neg !== b.neg;
  if (a.mant === 0n) return floatOf(neg, 0n, 0n);
  // Quotient mantissa at 66 bits, then round: (a.mant << 66) / b.mant is in [2^65, 2^67).
  const scaled = a.mant << 66n;
  const q = scaled / b.mant;
  const rem = scaled - q * b.mant;
  return roundFloat(neg, q, a.exp - b.exp - 66n, rem, b.mant);
}
