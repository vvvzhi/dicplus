import test from 'node:test';
import assert from 'node:assert/strict';
import { interleave, isDue, buildQueue, fieldKey, headwordKey } from '../src/queue.js';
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

test('交错：单语义场内按词头错开，同一个词的卡不连着刷', () => {
  // 初始词库常见状态：三个词同属 money and trade
  const mk = (headword, type) => ({
    entry: { headword, semantic_field: 'money and trade' },
    card: { type },
  });
  const items = [
    mk('bargain', 'recall'),
    mk('bargain', 'collocation'),
    mk('deal', 'recall'),
    mk('deal', 'collocation'),
    mk('discount', 'recall'),
    mk('discount', 'collocation'),
  ];

  const out = interleave(items, fieldKey, 2, headwordKey);
  assert.equal(out.length, items.length);

  // 相邻两张不应是同一个词
  for (let i = 1; i < out.length; i++) {
    assert.notEqual(
      out[i].entry.headword,
      out[i - 1].entry.headword,
      `位置 ${i} 连续出现同一个词 ${out[i].entry.headword}`,
    );
  }
});

test('交错：同一词头占多数时退化为可用的最优排列', () => {
  // 4 张 deal、1 张 discount：不可能完全错开，但不应出现连续 3 张
  const mk = (headword) => ({ entry: { headword, semantic_field: 'money' } });
  const items = [mk('deal'), mk('deal'), mk('deal'), mk('deal'), mk('discount')];
  const out = interleave(items, fieldKey, 2, headwordKey);

  assert.equal(out.length, 5);
  let run = 1;
  let worst = 1;
  for (let i = 1; i < out.length; i++) {
    run = out[i].entry.headword === out[i - 1].entry.headword ? run + 1 : 1;
    worst = Math.max(worst, run);
  }
  assert.ok(worst <= 2, `连续同词最多 ${worst} 张：${out.map((x) => x.entry.headword).join(',')}`);
});

test('交错：不给 itemKeyOf 时行为与原来一致（向后兼容）', () => {
  const items = Array.from({ length: 4 }, (_, i) => item(i, 'same'));
  const out = interleave(items, () => 'same', 2);
  assert.deepEqual(out.map((x) => x.id), [0, 1, 2, 3]);
});

test('headwordKey：取词头，缺失时为 ∅', () => {
  assert.equal(headwordKey({ entry: { headword: 'bargain' } }), 'bargain');
  assert.equal(headwordKey({}), '∅');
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
    card: {
      ...createCard({ initial_stability: 2, initial_difficulty: 5 }),
      state: 'review',
      reps: 1,
      lastReview,
      due,
    },
  });

  const items = [
    mk('money', '2026-11-01T00:00:00Z', '2026-11-05T00:00:00Z'), // 逾期 18 天
    mk('food', '2026-11-20T00:00:00Z', '2026-11-22T00:00:00Z'), // 逾期 1 天
    {
      entry: { headword: 'new', meta: { semantic_field: 'travel' } },
      card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), lastReview: null, due: now },
    },
  ];

  const { queue, stats } = buildQueue(items, { now });
  assert.equal(stats.review, 2);
  assert.equal(stats.new, 1);
  assert.equal(queue.length, 3);
  assert.equal(queue[0].entry.headword, 'money', '逾期最久应排首位');
  assert.equal(queue[2].entry.headword, 'new', '新卡排在后段');
});

test('buildQueue：未到期的卡不进队列', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const items = [
    {
      entry: { headword: 'fresh', meta: { semantic_field: 'x' } },
      card: {
        ...createCard({ initial_stability: 30, initial_difficulty: 5 }),
        state: 'review',
        reps: 1,
        lastReview: '2026-11-22T00:00:00Z',
        due: '2026-12-22T00:00:00Z',
      },
    },
  ];
  const { queue, stats } = buildQueue(items, { now });
  assert.equal(stats.review, 0);
  assert.equal(queue.length, 0);
});

test('buildQueue：maxNew 生效，并报告 backlog', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const items = Array.from({ length: 10 }, (_, i) => ({
    entry: { headword: `w${i}`, meta: { semantic_field: `f${i}` } },
    card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), lastReview: null, due: now },
  }));
  const { stats, queue } = buildQueue(items, { now, maxNew: 3 });
  assert.equal(stats.new, 10);
  assert.equal(queue.length, 3);
  assert.equal(stats.backlog, 7, '超出上限的新卡应计入 backlog');
});

test('buildQueue：maxNew 截断后仍保留语义场多样性（先交错再截断）', () => {
  // 真实场景：19 张新卡按文件顺序排列，前 12 张都属 money，shelf 排最后。
  // 若先 slice 再交错，shelf 会被整批切掉，跨场交错形同虚设。
  const now = new Date('2026-11-23T09:00:00Z');
  const mk = (headword, field) => ({
    entry: { headword, semantic_field: field },
    card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), lastReview: null, due: now },
  });

  const items = [
    ...Array.from({ length: 12 }, (_, i) => mk(`money${i}`, 'money and trade')),
    mk('shelf', 'furniture and storage'),
    mk('desk', 'furniture and storage'),
  ];

  const { queue } = buildQueue(items, { now, maxNew: 6 });
  const fields = new Set(queue.map((q) => q.entry.semantic_field));
  assert.equal(queue.length, 6);
  assert.ok(
    fields.has('furniture and storage'),
    `截断后的 6 张里必须有另一个语义场，实际只有：${[...fields].join(' / ')}`,
  );
});

test('buildQueue：单语义场时先交错再截断不会崩', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const items = Array.from({ length: 8 }, (_, i) => ({
    entry: { headword: `w${i}`, semantic_field: 'money and trade' },
    card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), lastReview: null, due: now },
  }));
  const { queue, stats } = buildQueue(items, { now, maxNew: 4 });
  assert.equal(queue.length, 4);
  assert.equal(stats.backlog, 4);
});

test('buildQueue：名额按语义场大小成比例分配，大场不被单词语义场挤掉', () => {
  // 真实数据形状：money and trade 有 5 个词共 23 张卡，
  // 而 shelf / corridor 各自独占一个语义场、各 5 张。
  // 若每个场平分名额，两个单词语义场会拿走 2/3，有 5 个词的 money 只分到 1 个词。
  const now = new Date('2026-11-23T09:00:00Z');
  const mk = (headword, field, type) => ({
    entry: { headword, semantic_field: field },
    card: { ...createCard({ initial_stability: 2, initial_difficulty: 5 }), type, lastReview: null, due: now },
  });

  const counts = { bargain: 3, deal: 5, discount: 5, sale: 5, receipt: 5 };
  const money = Object.entries(counts).flatMap(([w, n]) =>
    Array.from({ length: n }, (_, i) => mk(w, 'money and trade', `t${i}`)),
  );
  const solo = [
    ...Array.from({ length: 5 }, (_, i) => mk('shelf', 'furniture', `t${i}`)),
    ...Array.from({ length: 5 }, (_, i) => mk('corridor', 'spaces', `t${i}`)),
  ];

  const { queue } = buildQueue([...money, ...solo], { now, maxNew: 10 });
  const first = queue.slice(0, 10).map((q) => q.entry.headword);

  const moneyHeads = new Set(first.filter((h) => h in counts));
  assert.ok(
    moneyHeads.size >= 4,
    `前 10 张应覆盖 money 场里至少 4 个词，实际 ${moneyHeads.size} 个：${first.join(',')}`,
  );
  assert.ok(first.includes('bargain'), `只有 3 张卡的 bargain 不该被挤掉：${first.join(',')}`);

  // 同时不能反过来让大场霸屏：任何单个词在前 10 张里不超过 2 张
  for (const w of new Set(first)) {
    const n = first.filter((h) => h === w).length;
    assert.ok(n <= 2, `${w} 在前 10 张里出现 ${n} 次，集中练习`);
  }
});

test('buildQueue：学习阶段的卡按分钟级 due 入队，不看 R', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const learning = (headword, due) => ({
    entry: { headword, meta: { semantic_field: headword } },
    card: {
      ...createCard({ initial_stability: 2, initial_difficulty: 5 }),
      state: 'learning',
      step: 1,
      reps: 1,
      lastReview: '2026-11-23T08:55:00Z',
      due,
    },
  });
  const items = [
    learning('due-now', '2026-11-23T08:59:00Z'),
    learning('later', '2026-11-23T09:10:00Z'),
  ];

  const { queue, stats } = buildQueue(items, { now });
  assert.equal(stats.review, 1, '只有到期的学习卡入队');
  assert.equal(stats.new, 0, '学习卡不应算作新卡');
  assert.equal(queue[0].entry.headword, 'due-now');
});

test('buildQueue：有 lastReview 但 state 缺省的旧数据按复习处理', () => {
  const now = new Date('2026-11-23T09:00:00Z');
  const items = [
    {
      entry: { headword: 'legacy', meta: { semantic_field: 'l' } },
      card: {
        ...createCard({ initial_stability: 2, initial_difficulty: 5 }),
        lastReview: '2026-11-01T00:00:00Z',
        due: '2026-11-05T00:00:00Z',
      },
    },
  ];
  const { stats } = buildQueue(items, { now });
  assert.equal(stats.new, 0, '有 lastReview 就不该算新卡');
  assert.equal(stats.review, 1);
});

test('fieldKey：优先 memory.semantic_field，退化到首字母', () => {
  assert.equal(fieldKey({ entry: { memory: { semantic_field: 'money' } } }), 'money');
  assert.equal(fieldKey({ entry: { meta: { semantic_field: 'food' } } }), 'food');
  assert.equal(fieldKey({ entry: { headword: 'Apple' } }), 'a');
  assert.equal(fieldKey({}), '∅');
});
