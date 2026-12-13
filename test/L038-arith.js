// L038-arith: `+ - * / %` and unary minus (DESIGN.md "Leaves", "Values", "Errors"). Expected outcomes are
// OPA v1.23.0's: integers exact at any size, other arithmetic at 64-bit binary precision, a result's text
// the shortest decimal that reads back to it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ query, input: '{"a":"s","n":null,"arr":[1]}', ...extra });
const value = (query, extra = {}) => JSON.parse(run(query, extra))[0]?.bindings?.x;

function builtinError(query, code, message) {
  assert.throws(() => run(query, { strict: true }), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', code, message]);
    return true;
  });
}

test('integer arithmetic is exact at any size', () => {
  assert.match(run('x := 9007199254740993 + 1'), /"x":9007199254740994/);
  assert.match(run('x := 123456789123456789123456789 + 1'), /"x":123456789123456789123456790/);
  assert.match(run('x := 1000000007 * 1000000007'), /"x":1000000014000000049/);
  assert.match(run('x := 36893488147419103232 - 1'), /"x":36893488147419103231/);
  assert.equal(value('x := 5.0 % 2'), 1);
  assert.equal(value('x := -5 % 3'), -2);
  assert.equal(value('x := 5 % -3'), 2);
  assert.equal(value('x := 7 % 4'), 3);
});

test('other arithmetic is 64-bit binary arithmetic, printed shortest', () => {
  assert.equal(value('x := 0.1 + 0.2'), 0.3);
  assert.equal(value('x := 0.1 + 0.7'), 0.8);
  assert.equal(value('x := 0.3 - 0.1'), 0.2);
  assert.equal(value('x := 2.5 * 4'), 10);
  assert.equal(value('x := 5 / 2'), 2.5);
  assert.equal(value('x := 1 / 8'), 0.125);
  assert.match(run('x := 1e16 + 0.5'), /"x":1\.00000000000000005e\+16/);
  assert.match(run('x := 1e20 + 0.5'), /"x":100000000000000000000/);
  assert.match(run('x := 9007199254740992 + 0.5'), /"x":9\.0071992547409925e\+15/);
  // The exact text matters: bindings compare by value here, so read the raw text for these.
  assert.match(run('x := 1 / 3'), /"x":0\.33333333333333333334/);
  assert.match(run('x := 2 / 3'), /"x":0\.6666666666666666667/);
  assert.match(run('x := 100 / 7'), /"x":14\.285714285714285714/);
  assert.match(run('x := 1e21 + 0'), /"x":1000000000000000000000/);
  assert.match(run('x := 1e-7 + 0'), /"x":1e-07/);
  assert.match(run('x := 1234567.5 + 0'), /"x":1\.2345675e\+06/);
  assert.match(run('x := 123456.5 + 0'), /"x":123456\.5/);
  assert.match(run('x := 36893488147419103232 - 0.5'), /"x":36893488147419103230/);
  assert.match(run('x := 100000000000000000000 / 3'), /"x":33333333333333333334/);
  assert.match(run('x := 1e-400 * 1e-400'), /"x":9\.999999999999999999e-801/);
  assert.match(run('x := 1 / 3 * 3'), /"x":1/);
});

test('zero keeps its sign through the float path', () => {
  assert.match(run('x := 0 / -1'), /"x":-0/);
  assert.match(run('x := -0.0 / 1'), /"x":-0/);
  assert.match(run('x := 0 - 0.0'), /"x":0[,}]/);
  assert.match(run('x := 2.5 - 2.5'), /"x":0[,}]/);
});

test('minus on sets is their difference', () => {
  assert.deepEqual(value('x := {1, 2, 3} - {2}'), [1, 3]);
  assert.deepEqual(value('x := {1, 2} - {1, 2}'), []);
  assert.deepEqual(value('x := {1, {2, 3}} - {{3, 2}}'), [1]);
  assert.deepEqual(value('x := set() - {1}'), []);
});

test('unary minus is minus from zero', () => {
  assert.equal(value('x := -5'), -5);
  assert.equal(value('x := -input.a', { input: '{"a":2.5}' }), -2.5);
  builtinError('x := -input.a', 'eval_type_error', 'minus: operand 2 must be number but got string');
});

test('div and rem errors are OPA\'s, in OPA\'s order', () => {
  builtinError('x := 1 / 0', 'eval_builtin_error', 'div: divide by zero');
  builtinError('x := 1 / 0.0', 'eval_builtin_error', 'div: divide by zero');
  builtinError('x := 7 % 0', 'eval_builtin_error', 'rem: modulo by zero');
  builtinError('x := 1.1 % 1', 'eval_builtin_error', 'rem: modulo on floating-point number');
  builtinError('x := 5.5 % 0', 'eval_builtin_error', 'rem: modulo on floating-point number');
  // Not strict: the call is undefined.
  assert.equal(run('x := 1 / 0'), '[]');
  assert.equal(run('x := 7 % 0'), '[]');
});

test('operand type errors name the forced type', () => {
  builtinError('x := input.a + 1', 'eval_type_error', 'plus: operand 1 must be number but got string');
  builtinError('x := 1 + input.a', 'eval_type_error', 'plus: operand 2 must be number but got string');
  builtinError('x := input.n * 1', 'eval_type_error', 'mul: operand 1 must be number but got null');
  builtinError('x := input.arr - 1', 'eval_type_error', 'minus: operand 1 must be one of {number, set} but got array');
  assert.throws(
    () => rego({ modules: ['package t\n\np if { {1} - 1 }'], query: 'data.t.p = x', strict: true }),
    (err) => err.code === 'eval_type_error' && err.message === 'minus: operand 2 must be set but got number',
  );
  assert.throws(
    () => rego({ modules: ['package t\n\np if { 1 - {1} }'], query: 'data.t.p = x', strict: true }),
    (err) => err.code === 'eval_type_error' && err.message === 'minus: operand 2 must be number but got set',
  );
});

test('the output argument form works like any builtin\'s', () => {
  assert.equal(value('plus(1, 2, x)'), 3);
  assert.match(run('x := 1 + 2; plus(x, 10, y); y'), /"y":13/);
  assert.equal(run('plus(1, 2, 4)'), '[]');
});
