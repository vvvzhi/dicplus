import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  startSession,
  current,
  answer,
  persistSession,
  recordAnswer,
  summary,
  ensureState,
  remaining,
  nextDueIn,
  humanizeMs,
  isUnlocked,
  PRODUCTION_MIN_STABILITY,
} from '../src/session.js';
import { createCard, MINUTE } from '../src/fsrs.js';
import { loadState, cardKey, keyToFilename, keyToHistoryFilename } from '../src/deck.js';

const entry = {
  headword: 'bargain',
  senses: [
    { id: 's1', pos: 'n.', definition_zh: '划算的买卖', examples: [{ en: 'A real bargain.', zh: '真划算。' }], chunks: ['a real bargain'] },
  ],
  memory: { srs_seed: { initial_stability: 2, initial_difficulty: 5 }, contrast: [] },
};

const questionCard = (type) => ({
  type,
  prompt: `题目-${type}`,
  answer: 'bargain',
  distractors: [{ word: 'discount', why_wrong: '折扣比例' }],
  grading: ['用对词性'],
});

const item = (type) => ({
  entry,
  questionCard: questionCard(type),
  key: cardKey('bargain', 's1', type),
  sense_id: 's1',
  type,
  card: null,
});

const NOW = new Date('2026-11-23T09:00:00Z');

test('ensureState：无状态时用 srs_seed 建卡', () => {
  const card = ensureState(item('recall'), NOW);
  assert.equal(card.stability, 2);
  assert.equal(card.difficulty, 5);
  assert.equal(card.state, 'learning');
});

test('ensureState：缺 srs_seed 时报错', () => {
  const broken = { ...item('recall'), entry: { ...entry, memory: {} } };
  assert.throws(() => ensureState(broken, NOW), /srs_seed/);
});

test('startSession：recall/collocation 入队，production 因门槛被挡', () => {
  const s = startSession([item('recall'), item('collocation'), item('production')], { now: NOW });
  assert.equal(s.queue.length, 2);
  assert.equal(s.stats.new, 2);
  assert.equal(s.cursor, 0);
  assert.equal(remaining(s), 2);
  assert.equal(s.stats.locked, 1);
  assert.equal(s.locked[0].type, 'production');
  assert.match(s.locked[0].reason, /先学完同义项的 recall/);
});

test('answer：首答进入学习阶段，学习卡排回队尾', () => {
  const s0 = startSession([item('recall')], { now: NOW });
  const s1 = answer(s0, 3, { now: NOW });

  assert.equal(s1.log.length, 1);
  assert.equal(s1.log[0].phase, 'learning');
  assert.equal(s1.log[0].intervalMinutes, 10);
  // 原卡 + 重练卡
  assert.equal(s1.queue.length, 2);
  assert.ok(s1.queue[1].repeatAt instanceof Date);
});

test('current：重练卡未到期时返回等待时间', () => {
  const s0 = startSession([item('recall')], { now: NOW });
  const s1 = answer(s0, 3, { now: NOW });

  const soon = current(s1, new Date(NOW.getTime() + 1000));
  assert.equal(soon.item, null);
  assert.ok(soon.waitingMs > 0);

  const later = current(s1, new Date(NOW.getTime() + 10 * MINUTE));
  assert.ok(later.item, '到期后应返回该卡');
});

test('answer：学习卡到期后可再次作答并毕业', () => {
  const s0 = startSession([item('recall')], { now: NOW });
  const s1 = answer(s0, 3, { now: NOW });

  const due = s1.queue[1].repeatAt;
  const s2 = answer(s1, 3, { now: due });

  assert.equal(s2.log.length, 2);
  assert.equal(s2.log[1].graduated, true);
  assert.ok(s2.log[1].intervalDays >= 1);
  assert.equal(s2.states.get(s2.log[0].key).state, 'review');
});

test('answer：会话结束时 current 返回 null 且无等待', () => {
  const s0 = startSession([item('recall')], { now: NOW });
  // 用 Easy 让卡直接毕业，不产生重练卡
  const s1 = answer(s0, 4, { now: NOW });
  const c = current(s1, new Date(NOW.getTime() + 1000));
  assert.equal(c.item, null);
  assert.equal(c.waitingMs, 0);
});

test('answer：没有当前卡时抛错', () => {
  const s0 = startSession([item('recall')], { now: NOW });
  const s1 = answer(s0, 4, { now: NOW });
  assert.throws(() => answer(s1, 3, { now: NOW }), /没有可作答/);
});

test('answer：不修改入参会话', () => {
  const s0 = startSession([item('recall')], { now: NOW });
  const snapshot = JSON.stringify({ cursor: s0.cursor, log: s0.log.length, q: s0.queue.length });
  answer(s0, 3, { now: NOW });
  assert.equal(
    JSON.stringify({ cursor: s0.cursor, log: s0.log.length, q: s0.queue.length }),
    snapshot,
  );
});

test('persistSession：把作答耗时写进历史，缺省则留 null', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-hist-'));
  try {
    const s0 = startSession([item('recall')], { now: NOW });
    const s1 = answer(s0, 3, { now: NOW, elapsedMs: 4321 });
    const due = s1.queue[1].repeatAt;
    const s2 = answer(s1, 3, { now: due });

    const { history } = await persistSession(s2, dir, { historyDir: dir });
    assert.equal(history, 2);

    const rows = (await readFile(join(dir, keyToHistoryFilename(cardKey('bargain', 's1', 'recall'))), 'utf8'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.equal(rows[0].elapsedMs, 4321, '有交互来源就记真实耗时');
    assert.equal(rows[1].elapsedMs, null, '没给就不编一个数');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('persistSession：按卡写入，同一 key 以最后一次为准', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-state-'));
  try {
    const s0 = startSession([item('recall')], { now: NOW });
    const s1 = answer(s0, 3, { now: NOW });
    const due = s1.queue[1].repeatAt;
    const s2 = answer(s1, 3, { now: due });

    const { keys: written } = await persistSession(s2, dir);
    assert.equal(written.length, 1);

    const files = await readdir(dir);
    assert.deepEqual(files, [keyToFilename(cardKey('bargain', 's1', 'recall'))]);

    const state = await loadState(dir);
    const card = state.get(cardKey('bargain', 's1', 'recall'));
    assert.equal(card.state, 'review');
    assert.equal(card.reps, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('persistSession：多张卡分别落盘', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-state-'));
  try {
    const s0 = startSession(
      [item('recall'), item('collocation'), item('production')],
      { now: NOW },
    );
    // production 初始被门槛挡住，recall 毕业后才解锁
    assert.equal(s0.queue.length, 2);

    let s = s0;
    for (let i = 0; i < 3 && remaining(s) > 0; i++) {
      s = answer(s, 4, { now: new Date(NOW.getTime() + i * 1000) });
    }

    const { keys: written } = await persistSession(s, dir);
    assert.equal(written.length, 3);

    const state = await loadState(dir);
    assert.equal(state.size, 3);
    for (const type of ['recall', 'collocation', 'production']) {
      assert.equal(state.get(cardKey('bargain', 's1', type)).state, 'review');
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- 逐题落盘

test('recordAnswer：每答一张就落盘，历史不重复', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-rec-'));
  try {
    let s = startSession([item('recall')], { now: NOW });
    s = answer(s, 3, { now: NOW });
    const r1 = await recordAnswer(s, dir, { historyDir: dir });
    s = r1.session;
    assert.equal(r1.history, 1);
    assert.equal(r1.keys.length, 1);

    // 同一 key 的分钟级重练：历史要再加一行，状态仍是同一张卡
    const due = s.queue[1].repeatAt;
    s = answer(s, 3, { now: due });
    const r2 = await recordAnswer(s, dir, { historyDir: dir });
    s = r2.session;
    assert.equal(r2.history, 1);

    const rows = (await readFile(join(dir, keyToHistoryFilename(cardKey('bargain', 's1', 'recall'))), 'utf8'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.equal(rows.length, 2, '两次作答应有两行历史');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('recordAnswer：没有新作答时不写任何东西', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-rec-'));
  try {
    let s = startSession([item('recall')], { now: NOW });
    s = answer(s, 3, { now: NOW });
    s = (await recordAnswer(s, dir, { historyDir: dir })).session;

    const again = await recordAnswer(s, dir, { historyDir: dir });
    assert.equal(again.history, 0);
    assert.equal(again.keys.length, 0);
    const rows = (await readFile(join(dir, keyToHistoryFilename(cardKey('bargain', 's1', 'recall'))), 'utf8'))
      .trim()
      .split('\n');
    assert.equal(rows.length, 1, '重复调用不能重复追加');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('崩溃恢复：逐题落盘后中途停止，已完成的部分仍在盘上', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-crash-'));
  try {
    let s = startSession([item('recall'), item('collocation')], { now: NOW });
    s = answer(s, 3, { now: NOW });
    s = (await recordAnswer(s, dir, { historyDir: dir })).session;

    // 模拟「第二题答完但进程被杀」：只落盘第一题的状态与历史
    const state = await loadState(dir);
    assert.equal(state.size, 1, '第一题的状态应已写盘');
    assert.equal(state.get(cardKey('bargain', 's1', 'recall')).reps, 1);

    // 重启后重新读盘，能接着上次的进度
    const resumed = await loadState(dir);
    assert.ok(resumed.has(cardKey('bargain', 's1', 'recall')));
    assert.ok(!resumed.has(cardKey('bargain', 's1', 'collocation')));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('persistSession：逐题落盘之后再兜底，不会重复写历史', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-dup-'));
  try {
    let s = startSession([item('recall')], { now: NOW });
    s = answer(s, 3, { now: NOW });
    s = (await recordAnswer(s, dir, { historyDir: dir })).session;
    const due = s.queue[1].repeatAt;
    s = answer(s, 3, { now: due });
    s = (await recordAnswer(s, dir, { historyDir: dir })).session;

    const tail = await persistSession(s, dir, { historyDir: dir });
    assert.equal(tail.history, 0, '结束时不该把已落盘的历史再写一遍');

    const rows = (await readFile(join(dir, keyToHistoryFilename(cardKey('bargain', 's1', 'recall'))), 'utf8'))
      .trim()
      .split('\n');
    assert.equal(rows.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('persistSession：没有逐题落盘的调用方仍能一次写全', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dicplus-batch-'));
  try {
    let s = startSession([item('recall')], { now: NOW });
    s = answer(s, 3, { now: NOW });
    const due = s.queue[1].repeatAt;
    s = answer(s, 3, { now: due });

    const { history } = await persistSession(s, dir, { historyDir: dir });
    assert.equal(history, 2, '整体落盘要补齐所有未写的作答');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('summary：统计各评分与状态', () => {
  let s = startSession([item('recall'), item('production')], { now: NOW });
  s = answer(s, 4, { now: NOW });
  s = answer(s, 1, { now: NOW });

  const sum = summary(s);
  assert.equal(sum.answered, 2);
  assert.equal(sum.uniqueCards, 2);
  assert.equal(sum.byGrade[4], 1);
  assert.equal(sum.byGrade[1], 1);
  assert.equal(sum.graduated, 1);
  assert.equal(sum.accuracy, 0.5);
});

test('summary：空会话', () => {
  const s = startSession([], { now: NOW });
  const sum = summary(s);
  assert.equal(sum.answered, 0);
  assert.equal(sum.accuracy, null);
});

test('nextDueIn：返回最早的未来到期', () => {
  const s0 = startSession([item('recall')], { now: NOW });
  const s1 = answer(s0, 3, { now: NOW });
  const ms = nextDueIn(s1, NOW);
  assert.ok(ms > 0);
  assert.ok(ms <= 10 * MINUTE + 1000);
});

test('humanizeMs：分钟/小时/天', () => {
  assert.equal(humanizeMs(5 * MINUTE), '5 分钟');
  assert.equal(humanizeMs(3 * 60 * MINUTE), '3 小时');
  assert.equal(humanizeMs(3 * 24 * 60 * MINUTE), '3 天');
  assert.equal(humanizeMs(null), '—');
});

test('已有状态的卡：按状态而非新建', () => {
  const withState = {
    ...item('recall'),
    card: { ...createCard({ initial_stability: 9, initial_difficulty: 3 }, NOW), state: 'review', lastReview: new Date('2026-11-20T00:00:00Z'), due: new Date('2026-11-22T00:00:00Z') },
  };
  const s = startSession([withState], { now: NOW });
  assert.equal(s.queue[0].resolved.stability, 9);
  assert.equal(s.queue[0].resolved.state, 'review');
  assert.equal(s.stats.review, 1);
  assert.equal(s.stats.new, 0);
});

// ---------------------------------------------------------------- production 门槛

const withStored = (type, card) => ({ ...item(type), card });

const reviewCard = (over = {}) => ({
  ...createCard({ initial_stability: 2, initial_difficulty: 5 }, NOW),
  state: 'review',
  reps: 3,
  lastReview: new Date(NOW.getTime() - 3 * 86400000),
  due: new Date(NOW.getTime() - 86400000),
  ...over,
});

test('isUnlocked：非 production 一律放行', () => {
  for (const type of ['recall', 'collocation']) {
    assert.equal(isUnlocked(item(type), new Map()).allowed, true);
  }
});

test('isUnlocked：recall 未毕业 → 挡住 production', () => {
  const states = new Map([
    [
      cardKey('bargain', 's1', 'recall'),
      { ...createCard({ initial_stability: 2, initial_difficulty: 5 }, NOW), state: 'learning', step: 1 },
    ],
  ]);
  const r = isUnlocked(item('production'), states);
  assert.equal(r.allowed, false);
  assert.match(r.reason, /尚未毕业/);
});

test('isUnlocked：recall 毕业但 S < 1d → 挡住 production', () => {
  const states = new Map([[cardKey('bargain', 's1', 'recall'), reviewCard({ stability: 0.4 })]]);
  const r = isUnlocked(item('production'), states);
  assert.equal(r.allowed, false);
  assert.match(r.reason, /S=0\.40d/);
  assert.match(r.reason, /需达到 1d/);
});

test('isUnlocked：recall 毕业且 S ≥ 1d → 放行 production', () => {
  const states = new Map([[cardKey('bargain', 's1', 'recall'), reviewCard({ stability: 1 })]]);
  assert.equal(isUnlocked(item('production'), states).allowed, true);
});

test('isUnlocked：门槛按义项区分，不串用别的义项', () => {
  const states = new Map([[cardKey('bargain', 's2', 'recall'), reviewCard({ stability: 9 })]]);
  const prodS1 = { ...item('production'), sense_id: 's1' };
  assert.equal(isUnlocked(prodS1, states).allowed, false, 's2 的 recall 不该解锁 s1 的 production');
});

test('startSession：production 不占 maxNew 名额', () => {
  const s = startSession([item('production')], { now: NOW, maxNew: 5 });
  assert.equal(s.queue.length, 0);
  assert.equal(s.stats.locked, 1);
  assert.equal(s.stats.new, 0, '被挡的卡不应计入新卡数');
});

test('answer：recall 毕业当刻即解锁同义项 production', () => {
  const s0 = startSession([item('recall'), item('production')], { now: NOW });
  assert.equal(s0.queue.length, 1, 'production 初始被挡');
  assert.equal(s0.locked.length, 1);

  // Easy 直接毕业，S 由 srs_seed 锚定
  const s1 = answer(s0, 4, { now: NOW });
  const recallS = s1.states.get(cardKey('bargain', 's1', 'recall')).stability;
  assert.ok(recallS >= 1, `毕业后的 S 应 ≥ 1，实际 ${recallS}`);

  assert.equal(s1.locked.length, 0);
  assert.deepEqual(s1.unlockedNow, [cardKey('bargain', 's1', 'production')]);
  assert.ok(s1.queue.some((q) => q.type === 'production'), '解锁后应进入队列');

  const s2 = answer(s1, 4, { now: new Date(NOW.getTime() + 1000) });
  assert.equal(s2.log.length, 2, '解锁的卡应可作答');
});

test('answer：recall 仅进入学习步骤时不解锁 production', () => {
  const s0 = startSession([item('recall'), item('production')], { now: NOW });
  const s1 = answer(s0, 3, { now: NOW }); // Good → +10min，仍在 learning
  assert.equal(s1.locked.length, 1, '还没毕业，production 应继续锁着');
  assert.deepEqual(s1.unlockedNow, []);
  assert.ok(!s1.queue.some((q) => q.type === 'production'));
});

test('answer：解锁的卡一旦入队，不会重复加入', () => {
  const s0 = startSession([item('recall'), item('production')], { now: NOW });
  const s1 = answer(s0, 4, { now: NOW });
  assert.equal(s1.queue.filter((q) => q.type === 'production').length, 1);

  const s2 = answer(s1, 4, { now: new Date(NOW.getTime() + 1000) });
  assert.equal(s2.locked.length, 0);
  assert.deepEqual(s2.unlockedNow, [], '不应重复解锁');
  assert.equal(s2.queue.filter((q) => q.type === 'production').length, 1);
});

test('startSession：已满足门槛时 production 直接入队', () => {
  const recall = reviewCard({ stability: 3 });
  const s = startSession([withStored('recall', recall), item('production')], { now: NOW });
  assert.ok(s.queue.some((q) => q.type === 'production'));
  assert.equal(s.stats.locked, 0);
});
