# L038-arith — arithmetic

`+ - * / %` and unary minus over arbitrary-precision numbers, set difference, and the text of a result.

## What it does

- Registers the builtins `plus`, `minus`, `mul`, `div` and `rem`, and exports `add`, `subtract`,
  `multiply` and `divide` for the leaves that build on them.
- When both operands are integers, `plus`, `minus` and `mul` are exact big-integer operations, however
  many digits the operands have (`9007199254740993 + 1` is `9007199254740994`); `rem` is the big-integer
  remainder, sign of the dividend (`-5 % 3` is `-2`).
- Otherwise the operands are read as 64-bit binary floats (round to nearest, ties to even) and the
  operation is done at that precision; `div` always takes this path. So `0.1 + 0.2` is `0.3`,
  `1 / 3` is `0.33333333333333333334`, and `1e20 + 0.5` is `100000000000000000000`.
- A computed number's text is the integer's digits when the value is an integer, and otherwise the
  shortest decimal that reads back to the same 64-bit value, in Go's `%g` form: scientific when the
  decimal exponent is below -4 or at least 6 (`1e-07`, `1.2345675e+06`), fixed otherwise. Zero keeps
  its sign through the float path (`0 / -1` is `-0`); the integer path has no negative zero.
- `minus` on two sets is their difference (`{1, 2, 3} - {2}` is `{1, 3}`); on two numbers it is
  subtraction. Unary minus is `minus` from zero, so `-x` on a set reports `operand 2 must be number`.
- Errors are OPA's: `div: divide by zero`, `rem: modulo by zero`, `rem: modulo on floating-point
  number` (checked before the zero divisor), and operand type errors naming the type the other operand
  forces (`{1} - 1` reports `minus: operand 2 must be set but got number`).

## How it is wired

L005-eval answers these five names inside the evaluator as a stopgap (exact decimal arithmetic, set
difference undefined, `rem`'s errors in its own words). This leaf retires the five names from
`SIMPLE_BUILTINS` and registers table builtins instead, so the evaluator's builtin-table path — output
argument, strict builtin errors and all — runs them. The 64-bit float arithmetic and the shortest-digit
conversion are implemented over `bigint` in `src/builtins/arith.js`; no other file is touched.
