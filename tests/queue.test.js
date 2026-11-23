import test from 'node:test';
import assert from 'node:assert/strict';
import { interleave, isDue, buildQueue } from '../src/queue.js';
import { createCard } from '../src/fsrs.js';

const item = (id, field) => ({ id, entry: { meta: { semantic_field: field } } });

test('交错：同一语义场连续不超过 2 个', () => {
  const items = [
    ...Array.from({ length: 5 }, (_, i) => item(`m${i}`, 'money')),
    ...Array.from({ length: 5 }, (_, i) => item(`f${i}`, 'food')),
    ...Array.from({ length: 2 }, (_, i) => item(`t${i}`, 'travel')),
  ];
  const out = interleave(items, (i) => i.entry.meta.semantic_field, 2);
  assert.equal(out.length, items.length);

  let run = 1;
  for (let i = 1; i < out.length; i++) {
    const same = out[i].entry.meta.semantic_field === out[i - 1].entry.meta.semantic_field;
    run = same ? run + 1 : 1;
    assert.ok(run <= 2, `位置 ${i} 出现过长的连续同场：${run}`);
  }
});

test('交错：不丢项、不重复', () => {
  const items = Array.from({ length: 12 }, (_, i) => item(i, i % 3 === 0 ? 'a' : 'b'));
  const out = interleave(items, (i) => i.entry.meta.semantic_field, 2);
  assert.deepEqual(out.map((x) => x.id).sort(), items.map((x) => x.id).sort());
});

test('交错：单场也全部保留', () => {
  const items = Array.from({ length: 5 }, (_, i) => item(i, 'same'));
  const out = interleave(items, () => 'same', 2);
  assert.equal(out.length, 5);
});

test('isDue 判断到期', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  assert.equal(isDue({ due: '2026-11-22T09:00:00Z' }, now), true);
  assert.equal(isDue({ due: '2026-11-24T09:00:00Z' }, now), false);
  assert.equal(isDue(null, now), false);
});

test('buildQueue：新卡进 new，逾期卡进 review，并按紧急度排序', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const mk = (field, lastReview, due) => ({
    entry: { headword: field, meta: { semantic_field: field } },
    card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), lastReview, due },
  });

  const items = [
    mk('money', '2026-11-01T00:00:00Z', '2026-11-05T00:00:00Z'), // 逾期 18 天
    mk('food', '2026-11-20T00:00:00Z', '2026-11-22T00:00:00Z'),   // 逾期 1 天
    { entry: { headword: 'new', meta: { semantic_field: 'travel' } }, card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), lastReview: null, due: now } },
  ];

  const { queue, stats } = buildQueue(items, { now });
  assert.equal(stats.review, 2);
  assert.equal(stats.new, 1);
  assert.equal(queue.length, 3);
  // 逾期最久的应排在 review 组首位（新卡在后）
  assert.equal(queue[0].entry.headword, 'money');
});

test('buildQueue：未到期的卡不进队列', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const items = [
    {
      entry: { headword: 'fresh', meta: { semantic_field: 'x' } },
      card: { ...createCard({ initial_stability: 30, initial_difficulty: 5 }), lastReview: '2026-11-22T00:00:00Z', due: '2026-12-22T00:00:00Z' },
    },
  ];
  const { queue, stats } = buildQueue(items, { now });
  assert.equal(stats.review, 0);
  assert.equal(queue.length, 0);
});

test('buildQueue：maxNew 生效', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const items = Array.from({ length: 10 }, (_, i) => ({
    entry: { headword: `w${i}`, meta: { semantic_field: `f${i}` } },
    card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), lastReview: null, due: now },
  }));
  const { stats, queue } = buildQueue(items, { now, maxNew: 3 });
  assert.equal(stats.new, 10);
  assert.equal(queue.length, 3);
});
