// L038-arith: Arithmetic: `+ - * / %` and unary minus, exact over arbitrary-precision numbers, set difference, the
// text of a result. Its row is in DESIGN.md "Leaves".
//
// OPA's arithmetic (topdown/arithmetic.go over math/big) is two arithmetics. When both operands are integers,
// plus, minus and mul are exact big-integer operations, however many digits the operands have. Otherwise the
// operands are read as big.Float values of 64-bit precision (round to nearest, ties to even) and the operation
// is done at that precision; div always takes this path. rem is a big-integer remainder and refuses a
// non-integer operand ("rem: modulo on floating-point number") and a zero divisor ("rem: modulo by zero");
// div refuses a zero divisor ("div: divide by zero"). A computed number's text is the integer's digits when
// the value is an integer, and otherwise the shortest decimal that reads back to the same 64-bit value, in
// Go's %g form: scientific when the decimal exponent is below -4 or at least 6, fixed otherwise, the exponent
// signed and at least two digits. Zero keeps its sign through the float path (0 / -1 is -0); the integer path
// has no negative zero. The float arithmetic is arith/float.js's and the text arith/text.js's.
//
// minus on two sets is their difference; on two numbers it is subtraction. Its operand errors name the type
// the other operand forces: a set first operand makes the second's expected type "set", a number first
// operand makes it "number", and a first operand of any other type must be "one of {number, set}".
//
// L005-eval answers these five names inside the evaluator (eval/eval/builtins.js SIMPLE_BUILTINS) as a
// stopgap until this leaf lands, and that stopgap leaves set difference undefined and writes rem's errors in
// its own words. Registering the table entries alone would never be reached, so this module also retires the
// five names from SIMPLE_BUILTINS: from then on the evaluator's builtin-table path (output argument, strict
// errors and all) calls the functions below, which is the form DESIGN.md "Builtins" gives a builtin.

import { builtinError, operandOf, operandTypeError } from '../core/operands.js';
import { decimalOf, num } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';
import { isNumber, isSet, setOf } from '../core/value.js';
import { SIMPLE_BUILTINS } from '../eval/eval/builtins.js';
import { addFloat, divFloat, floatOf, floatOfNumber, mulFloat } from './arith/float.js';
import { floatText } from './arith/text.js';

const NAMES = ['plus', 'minus', 'mul', 'div', 'rem'];
for (const name of NAMES) SIMPLE_BUILTINS.delete(name);

// The exact integer value of n as a bigint, or null when n is not an integer (or its integer text would
// run past a million digits, far beyond any case).
function intOf(n) {
  const d = decimalOf(n);
  if (d.sign === 0) return 0n;
  const zeros = d.exp - BigInt(d.digits.length);
  if (zeros < 0n || zeros > 1000000n) return null;
  return BigInt(d.sign) * BigInt(d.digits) * 10n ** zeros;
}

const floatResult = (f) => num(floatText(f));

// add(a, b): the RegoNumber a + b.
export function add(a, b) {
  operandOf('plus', 1, a, 'number');
  operandOf('plus', 2, b, 'number');
  const ai = intOf(a);
  const bi = intOf(b);
  if (ai !== null && bi !== null) return num(ai + bi);
  return floatResult(addFloat(floatOfNumber(a), floatOfNumber(b)));
}

// subtract(a, b): the RegoNumber a - b.
export function subtract(a, b) {
  operandOf('minus', 1, a, 'number');
  operandOf('minus', 2, b, 'number');
  const ai = intOf(a);
  const bi = intOf(b);
  if (ai !== null && bi !== null) return num(ai - bi);
  const fb = floatOfNumber(b);
  return floatResult(addFloat(floatOfNumber(a), floatOf(!fb.neg, fb.mant, fb.exp)));
}

// multiply(a, b): the RegoNumber a * b.
export function multiply(a, b) {
  operandOf('mul', 1, a, 'number');
  operandOf('mul', 2, b, 'number');
  const ai = intOf(a);
  const bi = intOf(b);
  if (ai !== null && bi !== null) return num(ai * bi);
  return floatResult(mulFloat(floatOfNumber(a), floatOfNumber(b)));
}

// divide(a, b): the RegoNumber a / b; throws div's errors.
export function divide(a, b) {
  operandOf('div', 1, a, 'number');
  operandOf('div', 2, b, 'number');
  if (decimalOf(b).sign === 0) throw builtinError('div', 'divide by zero');
  return floatResult(divFloat(floatOfNumber(a), floatOfNumber(b)));
}

function minus([a, b]) {
  if (isSet(a)) {
    if (!isSet(b)) throw operandTypeError('minus', 2, b, 'set');
    return setOf(a.values().filter((v) => !b.has(v)));
  }
  if (isNumber(a)) {
    if (!isNumber(b)) throw operandTypeError('minus', 2, b, 'number');
    return subtract(a, b);
  }
  throw operandTypeError('minus', 1, a, 'number', 'set');
}

function rem([a, b]) {
  operandOf('rem', 1, a, 'number');
  operandOf('rem', 2, b, 'number');
  const ai = intOf(a);
  const bi = intOf(b);
  if (ai === null || bi === null) throw builtinError('rem', 'modulo on floating-point number');
  if (bi === 0n) throw builtinError('rem', 'modulo by zero');
  return num(ai % bi);
}

defineBuiltin('plus', { fn: ([a, b]) => add(a, b) });
defineBuiltin('minus', { fn: minus });
defineBuiltin('mul', { fn: ([a, b]) => multiply(a, b) });
defineBuiltin('div', { fn: ([a, b]) => divide(a, b) });
defineBuiltin('rem', { fn: rem });
