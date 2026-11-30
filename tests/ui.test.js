import test from 'node:test';
import assert from 'node:assert/strict';
import { groupLocked, renderAnswer } from '../src/ui.js';
import { noteFromCard, MODEL_FIELDS } from '../src/anki/apkg.js';

const locked = (headword, type, sense_id, reason = '需先学完同义项的 recall 卡') => ({
  headword,
  type,
  sense_id,
  reason,
});

test('groupLocked：同一词只有一个义项时不加义项标注', () => {
  const out = groupLocked([locked('shelf', 'production', 's1')]);
  assert.equal(out.length, 1);
  assert.equal(out[0].cards, 'shelf/production');
});

test('groupLocked：同一词的多个义项各带一张同题型卡时，用义项区分', () => {
  // 真实场景：momentum 的 s1 与 s2 都有 production，
  // 只写「momentum/production」会出现两条一模一样的条目，看着像重复数据。
  const out = groupLocked([
    locked('momentum', 'production', 's1'),
    locked('momentum', 'production', 's2'),
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].cards, 'momentum/production(s1)、momentum/production(s2)');
});

test('groupLocked：缺 sense_id 时仍可读，不拼出 (undefined)', () => {
  const out = groupLocked([
    locked('deal', 'production', undefined),
    locked('deal', 'production', undefined),
  ]);
  assert.ok(!out[0].cards.includes('undefined'), `实际输出：${out[0].cards}`);
});

test('groupLocked：按原因分组，不同原因各占一条', () => {
  const out = groupLocked([
    locked('a', 'production', 's1', 'recall 尚未毕业'),
    locked('b', 'production', 's1', 'recall 尚未毕业'),
    locked('c', 'production', 's1', 'recall 的 S=0.50d，需达到 1d'),
  ]);
  assert.equal(out.length, 2);
  const byReason = new Map(out.map((o) => [o.reason, o.cards]));
  assert.equal(byReason.get('recall 尚未毕业'), 'a/production、b/production');
  assert.equal(byReason.get('recall 的 S=0.50d，需达到 1d'), 'c/production');
});

test('groupLocked：空输入返回空数组', () => {
  assert.deepEqual(groupLocked([]), []);
});

// ---------------------------------------------------------------- 答案页的易错提示

const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

const entryWith = (contrast) => ({
  headword: 'carry out',
  phonetics: { brE: '/x/' },
  senses: [
    { id: 's1', pos: 'phrase', definition_zh: '执行', examples: [], chunks: [] },
    { id: 's2', pos: 'phrase', definition_zh: '搬出去', examples: [], chunks: [] },
  ],
  memory: { contrast },
});

const answerFor = (entry, sense_id, type = 'recall') =>
  strip(renderAnswer({ entry, questionCard: { answer: 'carry out', prompt: 'x' }, type, sense_id }));

test('renderAnswer：易错提示只取本义项那条（多义词不串味）', () => {
  // 真实缺陷：carry out 的 s2「搬出去」卡曾显示 s1「执行」义项的错误，
  // 学生看到的是别人的错，等于没给提示还多给了一条误导。
  const entry = entryWith([
    { with: 'carry on', sense_id: 's1', distinction: 'd', l1_interference: '*We carried on the plan*' },
    { with: 'take out', sense_id: 's2', distinction: 'd', l1_interference: '*The nurses took him out*' },
  ]);

  const s1 = answerFor(entry, 's1');
  assert.ok(s1.includes('*We carried on the plan*'), s1);
  assert.ok(!s1.includes('*The nurses took him out*'), 's1 卡不该出现 s2 的错误');

  const s2 = answerFor(entry, 's2');
  assert.ok(s2.includes('*The nurses took him out*'), s2);
  assert.ok(!s2.includes('*We carried on the plan*'), 's2 卡不该出现 s1 的错误');
});

test('renderAnswer：标了 sense_id 的辨析优先于不带 sense_id 的通用辨析', () => {
  const entry = entryWith([
    { with: 'generic', distinction: 'd', l1_interference: '*通用错误*' },
    { with: 'specific', sense_id: 's2', distinction: 'd', l1_interference: '*s2 专属错误*' },
  ]);
  const s2 = answerFor(entry, 's2');
  assert.ok(s2.includes('*s2 专属错误*'), s2);
});

test('renderAnswer：没有本义项辨析时退回不带 sense_id 的通用条目', () => {
  const entry = entryWith([{ with: 'generic', distinction: 'd', l1_interference: '*通用错误*' }]);
  for (const sid of ['s1', 's2']) {
    assert.ok(answerFor(entry, sid).includes('*通用错误*'), `${sid} 应回退到通用辨析`);
  }
});

test('renderAnswer：易错提示与义项全无关联时不乱挂（宁可不显示）', () => {
  const entry = entryWith([
    { with: 'other', sense_id: 's1', distinction: 'd', l1_interference: '*s1 的错误*' },
  ]);
  assert.ok(!answerFor(entry, 's2').includes('*s1 的错误*'));
});

test('renderAnswer：非 recall 卡不显示易错提示', () => {
  const entry = entryWith([{ with: 'x', distinction: 'd', l1_interference: '*错误*' }]);
  assert.ok(!answerFor(entry, 's1', 'production').includes('易错'));
});

test('renderAnswer：通用兜底排在专属前面时，专属仍然优先', () => {
  // 旧规则 find(c => !c.sense_id || c.sense_id === senseId) 会先命中通用条目，
  // 正是 apkg.js 曾经的顺序错误。这里固定两边共用的正确顺序。
  const entry = entryWith([
    { with: 'generic', distinction: 'd', l1_interference: '*通用错误*' },
    { with: 'specific', sense_id: 's2', distinction: 'd', l1_interference: '*s2 专属错误*' },
  ]);
  const s2 = answerFor(entry, 's2');
  assert.ok(s2.includes('*s2 专属错误*'));
  assert.ok(!s2.includes('*通用错误*'));
});

test('终端与 Anki 导出对同一义项给出同一条易错提示', () => {
  const entry = entryWith([
    { with: 'generic', distinction: 'd', l1_interference: '*通用错误*' },
    { with: 'specific', sense_id: 's2', distinction: 'd', l1_interference: '*s2 专属错误*' },
  ]);
  for (const sid of ['s1', 's2']) {
    const terminal = answerFor(entry, sid);
    const anki = noteFromCard(entry, { type: 'recall', prompt: 'p', answer: 'a', sense_id: sid })
      .fields[MODEL_FIELDS.indexOf('Detail')];
    const text = sid === 's2' ? '*s2 专属错误*' : '*通用错误*';
    assert.ok(terminal.includes(text), `终端 ${sid}：${terminal}`);
    assert.ok(anki.includes(text), `Anki ${sid}：${anki}`);
  }
});
