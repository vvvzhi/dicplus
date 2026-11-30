import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_TYPES, TYPE_LABEL, TYPE_ORDER } from '../src/core/cardTypes.js';
import { C, displayWidth, padEndW } from '../src/terminal.js';
import { C as OutputC, displayWidth as outputWidth, padEndW as outputPad } from '../src/cli/output.js';
import { CARD_TYPES as ApkgTypes } from '../src/anki/apkg.js';
import { CARD_TYPES as CoverageTypes } from '../src/coverage.js';

test('题型常量只有一个顺序：所有消费方都引用同一份', () => {
  assert.deepEqual([...CARD_TYPES], ['recall', 'collocation', 'production']);
  assert.strictEqual(TYPE_ORDER, CARD_TYPES);
  assert.strictEqual(ApkgTypes, CARD_TYPES);
  assert.strictEqual(CoverageTypes, CARD_TYPES);
  assert.deepEqual(Object.keys(TYPE_LABEL), [...CARD_TYPES]);
});

test('ANSI 色板与 CJK 显示宽度在 UI 与 CLI 间共享', () => {
  assert.strictEqual(OutputC.red, C.red);
  assert.strictEqual(OutputC.bold, C.bold);
  assert.strictEqual(outputWidth, displayWidth);
  assert.strictEqual(outputPad, padEndW);
  assert.equal(displayWidth('规划表'), 6, '三个汉字各占两列');
  assert.equal(padEndW('规划', 6), '规划  ');
  assert.equal(C.red('x'), '\x1b[31mx\x1b[0m');
});
