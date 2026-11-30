import test from 'node:test';
import assert from 'node:assert/strict';
import { interferenceFor, interferenceTextFor } from '../src/core/contrast.js';

const entry = (contrast) => ({
  headword: 'carry out',
  senses: [{ id: 's1' }, { id: 's2' }, { id: 's3' }],
  memory: { contrast },
});

test('contrast：专属条目优先于通用兜底，不受数组顺序影响', () => {
  const e = entry([
    { with: 'generic', l1_interference: '*通用错误*' },
    { with: 'own', sense_id: 's2', l1_interference: '*s2 专属错误*' },
  ]);
  assert.equal(interferenceFor(e, 's2').with, 'own');
  assert.equal(interferenceTextFor(e, 's2'), '*s2 专属错误*');
});

test('contrast：没有专属条目时回退到不带 sense_id 的通用条目', () => {
  const e = entry([
    { with: 'other', sense_id: 's1', l1_interference: '*s1 专属错误*' },
    { with: 'generic', l1_interference: '*通用错误*' },
  ]);
  assert.equal(interferenceFor(e, 's3').with, 'generic');
  assert.equal(interferenceTextFor(e, 's3'), '*通用错误*');
});

test('contrast：既无专属也无通用时返回 null，不拿别的义项顶上', () => {
  const e = entry([{ with: 'other', sense_id: 's1', l1_interference: '*s1 专属错误*' }]);
  assert.equal(interferenceFor(e, 's3'), null);
  assert.equal(interferenceTextFor(e, 's3'), null);
});

test('contrast：l1_interference 为空的条目不算命中', () => {
  const e = entry([
    { with: 'empty', sense_id: 's2', l1_interference: '   ' },
    { with: 'generic', l1_interference: '*通用错误*' },
  ]);
  assert.equal(interferenceFor(e, 's2').with, 'generic');
});

test('contrast：senseId 缺省时回退到首个义项的专属条目', () => {
  const e = entry([
    { with: 's3', sense_id: 's3', l1_interference: '*s3 错误*' },
    { with: 's1', sense_id: 's1', l1_interference: '*s1 错误*' },
  ]);
  assert.equal(interferenceTextFor(e), '*s1 错误*');
});
