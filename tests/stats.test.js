import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LEECH_THRESHOLD,
  isLeech,
  forecast,
  isRetrievalAttempt,
  retentionOf,
  retentionStats,
  collectLeeches,
  newLeechesInLog,
  formatPct,
} from '../src/stats.js';

const DAY = 86400000;
const NOW = new Date('2026-11-26T09:00:00Z');

const card = (over = {}) => ({
  state: 'review',
  stability: 5,
  difficulty: 4,
  reps: 2,
  lapses: 0,
  lastReview: new Date(NOW.getTime() - 3 * DAY),
  due: new Date(NOW.getTime() + 2 * DAY),
  ...over,
});

test('isLeech：达到阈值才算顽固，阈值可调', () => {
  assert.equal(isLeech(card({ lapses: 3 })), false);
  assert.equal(isLeech(card({ lapses: DEFAULT_LEECH_THRESHOLD })), true);
  assert.equal(isLeech(card({ lapses: 4 }), 3), true);
  assert.equal(isLeech({}), false, '缺 lapses 视为 0');
  assert.equal(isLeech(null), false);
});

test('forecast：按天分桶，逾期并到今天', () => {
  const states = new Map([
    ['a', card({ due: new Date(NOW.getTime() - 2 * DAY) })], // 逾期
    ['b', card({ due: new Date(NOW.getTime() + 1 * DAY) })],
    ['c', card({ due: new Date(NOW.getTime() + 1 * DAY) })],
    ['d', card({ due: new Date(NOW.getTime() + 3 * DAY) })],
    ['e', card({ due: new Date(NOW.getTime() + 30 * DAY) })], // 超出 7 天窗口
  ]);
  const f = forecast(states, { now: NOW, days: 7 });

  assert.equal(f.days, 7);
  assert.equal(f.buckets.length, 7);
  assert.equal(f.overdue, 1);
  assert.equal(f.today, 1, '逾期卡算进今天');
  assert.equal(f.buckets[1].count, 2);
  assert.equal(f.buckets[3].count, 1);
  assert.equal(f.scheduled, 5, '所有有 due 的卡都算已安排');
});

test('forecast：新卡不进预测，学习卡单独计数', () => {
  const states = new Map([
    ['new', { due: new Date(NOW), lastReview: null, state: 'learning' }],
    ['learn', card({ state: 'learning', due: new Date(NOW.getTime() - 60000) })],
    ['review', card()],
  ]);
  const f = forecast(states, { now: NOW, days: 3 });
  assert.equal(f.scheduled, 2, '从未作答的卡不欠工作量');
  assert.equal(f.learning, 1);
  assert.equal(f.reviewing, 1);
});

test('forecast：接受数组输入', () => {
  const f = forecast([card({ due: new Date(NOW.getTime() + 2 * DAY) })], { now: NOW, days: 3 });
  assert.equal(f.buckets[2].count, 1);
});

test('forecast：空输入不炸', () => {
  for (const empty of [new Map(), [], null]) {
    const f = forecast(empty, { now: NOW, days: 3 });
    assert.equal(f.scheduled, 0);
    assert.equal(f.buckets.length, 3);
  }
});

test('isRetrievalAttempt：只有作答前已毕业的才算提取练习', () => {
  assert.equal(isRetrievalAttempt({ stateBefore: 'review' }), true);
  assert.equal(isRetrievalAttempt({ stateBefore: 'learning' }), false, '学习步骤不是提取');
  assert.equal(isRetrievalAttempt({ stateBefore: null }), false, '新卡首次作答不算');
  assert.equal(isRetrievalAttempt({}), false);
});

test('retentionOf：Again 算遗忘，Hard/Good/Easy 都算想起来', () => {
  const records = [
    { stateBefore: 'review', grade: 1 },
    { stateBefore: 'review', grade: 2 },
    { stateBefore: 'review', grade: 3 },
    { stateBefore: 'review', grade: 4 },
    { stateBefore: 'learning', grade: 1 }, // 不计入
  ];
  const r = retentionOf(records);
  assert.equal(r.reviews, 4);
  assert.equal(r.again, 1);
  assert.equal(r.retention, 0.75);
});

test('retentionOf：没有复习记录时保留率为 null 而不是 0', () => {
  assert.deepEqual(retentionOf([]), { reviews: 0, again: 0, retention: null });
  assert.equal(retentionOf([{ stateBefore: 'learning', grade: 1 }]).retention, null);
});

test('retentionStats：按题型分开算，混合会掩盖差异', () => {
  const history = new Map([
    [
      'bargain::s1::recall',
      [
        { stateBefore: 'review', grade: 3, type: 'recall' },
        { stateBefore: 'review', grade: 3, type: 'recall' },
        { stateBefore: 'review', grade: 3, type: 'recall' },
        { stateBefore: 'review', grade: 3, type: 'recall' },
      ],
    ],
    [
      'bargain::s1::production',
      [
        { stateBefore: 'review', grade: 1, type: 'production' },
        { stateBefore: 'review', grade: 1, type: 'production' },
        { stateBefore: 'review', grade: 2, type: 'production' },
        { stateBefore: 'review', grade: 2, type: 'production' },
      ],
    ],
  ]);
  const s = retentionStats(history);
  assert.equal(s.reviews, 8);
  assert.equal(s.again, 2);
  assert.equal(s.retention, 0.75);

  const recall = s.byType.find((t) => t.type === 'recall');
  const prod = s.byType.find((t) => t.type === 'production');
  assert.equal(recall.retention, 1, 'recall 全对');
  assert.equal(prod.retention, 0.5, 'production 一半遗忘——这才是要看出来的');
  assert.equal(s.byType[0].type, 'recall', '按 recall/collocation/production 的固定顺序');
});

test('retentionStats：旧记录没有 type 字段时从 key 里取', () => {
  const history = new Map([
    ['hold::s2::collocation', [{ stateBefore: 'review', grade: 1 }]],
  ]);
  const s = retentionStats(history);
  assert.equal(s.byType[0].type, 'collocation');
});

test('retentionStats：空历史返回 null 保留率', () => {
  const s = retentionStats(new Map());
  assert.equal(s.reviews, 0);
  assert.equal(s.retention, null);
  assert.deepEqual(s.byType, []);
});

test('collectLeeches：带上记忆策略，谐音要能被看出来', () => {
  const states = new Map([
    ['bargain::s1::recall', card({ lapses: 5, reps: 9 })],
    ['shelf::s1::recall', card({ lapses: 1 })],
  ]);
  const entries = [
    {
      headword: 'bargain',
      senses: [{ id: 's1', definition_zh: '划算的买卖' }],
      memory: { mnemonic: { strategy: '谐音', reliability: '低' }, core_image: '集市砍价' },
    },
    { headword: 'shelf', senses: [{ id: 's1', definition_zh: '架子' }], memory: {} },
  ];

  const out = collectLeeches(states, entries);
  assert.equal(out.length, 1, '只有跨阈值的卡进名单');
  const l = out[0];
  assert.equal(l.headword, 'bargain');
  assert.equal(l.sense_id, 's1');
  assert.deepEqual(l.types, ['recall']);
  assert.equal(l.lapses, 5);
  assert.equal(l.definition_zh, '划算的买卖');
  assert.equal(l.strategy, '谐音');
  assert.equal(l.reliability, '低');
  assert.equal(l.core_image, '集市砍价');
});

test('collectLeeches：同一词条的多张卡合成一条，题型全列出来', () => {
  const states = new Map([
    ['bargain::s1::recall', card({ lapses: 4, reps: 8, stability: 6 })],
    ['bargain::s1::collocation', card({ lapses: 5, reps: 9, stability: 2 })],
    ['bargain::s1::production', card({ lapses: 1 })], // 未达阈值
  ]);
  const out = collectLeeches(states, [{ headword: 'bargain', senses: [{ id: 's1' }], memory: {} }]);

  assert.equal(out.length, 1, '一个词一条，不是一张卡一条');
  const l = out[0];
  assert.deepEqual(l.types, ['recall', 'collocation'], '只列达到阈值的题型');
  assert.equal(l.lapses, 9, '合计 4+5');
  assert.equal(l.maxLapses, 5, '排序用单卡最高值');
  assert.equal(l.stability, 2, '取最弱那张的稳定性');
});

test('collectLeeches：同一词的不同义项分开列', () => {
  const states = new Map([
    ['break::s1::recall', card({ lapses: 4 })],
    ['break::s3::recall', card({ lapses: 6 })],
  ]);
  const out = collectLeeches(states, []);
  assert.equal(out.length, 2, '不同义项是不同的问题，不能合并');
  assert.equal(out[0].sense_id, 's3', '遗忘多的排前面');
});

test('collectLeeches：词条不存在时不炸，字段留空', () => {
  const states = new Map([['ghost::s1::recall', card({ lapses: 9 })]]);
  const out = collectLeeches(states, []);
  assert.equal(out.length, 1);
  assert.equal(out[0].definition_zh, null);
  assert.equal(out[0].strategy, null);
});

test('collectLeeches：按遗忘次数降序，同数按词头', () => {
  const states = new Map([
    ['b::s1::recall', card({ lapses: 4 })],
    ['a::s1::recall', card({ lapses: 6 })],
    ['c::s1::recall', card({ lapses: 4 })],
  ]);
  const out = collectLeeches(states, []);
  assert.deepEqual(out.map((l) => l.headword), ['a', 'b', 'c']);
});

test('newLeechesInLog：只报「刚刚跨过阈值」的卡', () => {
  const log = [
    { key: 'a::s1::recall', headword: 'a', lapsesBefore: 3, lapses: 4 }, // 刚跨过
    { key: 'b::s1::recall', headword: 'b', lapsesBefore: 7, lapses: 8 }, // 早就顽固
    { key: 'c::s1::recall', headword: 'c', lapsesBefore: 0, lapses: 1 }, // 还差得远
    { key: 'a::s1::recall', headword: 'a', lapsesBefore: 4, lapses: 5 }, // 已报过，去重
  ];
  const out = newLeechesInLog(log);
  assert.equal(out.length, 1);
  assert.equal(out[0].key, 'a::s1::recall');
  assert.equal(out[0].lapses, 5, '同一张卡取最后一次的计数');
});

test('newLeechesInLog：阈值可调，空日志返回空数组', () => {
  const log = [{ key: 'x::s1::recall', lapsesBefore: 1, lapses: 2 }];
  assert.equal(newLeechesInLog(log, { threshold: 2 }).length, 1);
  assert.equal(newLeechesInLog(log, { threshold: 3 }).length, 0);
  assert.deepEqual(newLeechesInLog([]), []);
  assert.deepEqual(newLeechesInLog(null), []);
});

test('newLeechesInLog：缺 lapsesBefore 的旧记录不误报', () => {
  const log = [{ key: 'x::s1::recall', lapses: 9 }];
  assert.equal(newLeechesInLog(log).length, 0, '不知道之前几次就不说「刚刚变坏」');
});

test('formatPct：无样本给占位符', () => {
  assert.equal(formatPct(0.9), '90.0%');
  assert.equal(formatPct(0.9, 0), '90%');
  assert.equal(formatPct(null), '—');
  assert.equal(formatPct(undefined), '—');
  assert.equal(formatPct(NaN), '—');
  assert.equal(formatPct(0), '0.0%', '真的是 0 就写 0，不写占位符');
});
