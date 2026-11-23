import test from 'node:test';
import assert from 'node:assert/strict';
import {
  retrievability,
  nextInterval,
  initStability,
  initDifficulty,
  nextStability,
  nextDifficulty,
  firstStability,
  firstDifficulty,
  createCard,
  review,
  simulate,
  MIN_STABILITY,
} from '../src/fsrs.js';

test('可提取性：t=0 时为 1，随时间单调下降', () => {
  assert.equal(retrievability(0, 2), 1);
  const r1 = retrievability(1, 2);
  const r5 = retrievability(5, 2);
  const r50 = retrievability(50, 2);
  assert.ok(r1 > r5 && r5 > r50, '应单调下降');
  assert.ok(r50 > 0 && r50 < 1);
});

test('可提取性：S 较大时同一时刻保留率更高', () => {
  assert.ok(retrievability(10, 50) > retrievability(10, 5));
});

test('可提取性：非法参数抛错', () => {
  assert.throws(() => retrievability(1, 0), RangeError);
  assert.throws(() => retrievability(1, -1), RangeError);
});

test('间隔：目标保留率 0.9 时，间隔与稳定性成正比', () => {
  const a = nextInterval(1);
  const b = nextInterval(10);
  assert.ok(b > a);
  assert.ok(a >= 1, '间隔至少 1 天');
});

test('间隔：保留率越高间隔越短', () => {
  assert.ok(nextInterval(10, 0.95) < nextInterval(10, 0.8));
});

test('间隔：非法保留率抛错', () => {
  assert.throws(() => nextInterval(10, 1), RangeError);
  assert.throws(() => nextInterval(10, 0), RangeError);
});

test('初始稳定性随评分单调递增', () => {
  const s = [1, 2, 3, 4].map((g) => initStability(g));
  for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1]);
});

test('初始难度随评分单调递减，且落在 [1,10]', () => {
  const d = [1, 2, 3, 4].map((g) => initDifficulty(g));
  for (let i = 1; i < d.length; i++) assert.ok(d[i] < d[i - 1]);
  for (const v of d) assert.ok(v >= 1 && v <= 10);
});

test('评分非法时抛错', () => {
  for (const bad of [0, 5, 2.5, '3', null]) {
    assert.throws(() => initStability(bad), RangeError);
  }
});

test('成功回忆：R 越高增益越小（合意困难）', () => {
  const easy = nextStability(5, 5, 0.95, 3);
  const hard = nextStability(5, 5, 0.6, 3);
  assert.ok(hard > easy, '回忆越吃力，稳定性增益越大');
});

test('遗忘（Again）后稳定性下降但不为负', () => {
  const before = 10;
  const after = nextStability(5, before, 0.9, 1);
  assert.ok(after > 0 && after < before);
  assert.ok(after >= MIN_STABILITY);
});

test('难度：Good 基本稳定，Again 上升，Easy 下降', () => {
  const base = 5;
  assert.ok(nextDifficulty(base, 1) > base, 'Again 应升难度');
  assert.ok(nextDifficulty(base, 4) < base, 'Easy 应降难度');
});

test('难度始终被夹在 [1,10]', () => {
  let d = 9.9;
  for (let i = 0; i < 20; i++) d = nextDifficulty(d, 1);
  assert.ok(d <= 10);
  let e = 1.1;
  for (let i = 0; i < 20; i++) e = nextDifficulty(e, 4);
  assert.ok(e >= 1);
});

test('createCard 校验种子', () => {
  const c = createCard({ initial_stability: 2, initial_difficulty: 5 });
  assert.equal(c.stability, 2);
  assert.equal(c.reps, 0);
  assert.throws(() => createCard({ initial_stability: 0, initial_difficulty: 5 }), RangeError);
  assert.throws(() => createCard({ initial_stability: 2, initial_difficulty: 11 }), RangeError);
});

test('review 不修改入参（纯函数）', () => {
  const card = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const snapshot = JSON.stringify(card);
  review(card, 3, { now: new Date('2026-01-02T00:00:00Z') });
  assert.equal(JSON.stringify(card), snapshot);
});

test('review 首次评分：以词条先验为锚，而非丢弃 srs_seed', () => {
  const card = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const { card: next, outcome } = review(card, 3, { now: new Date('2026-01-01T00:00:00Z') });
  // S 先验为「按 Good 预估」，Good 评分下应原样保留
  assert.equal(next.stability, 2);
  assert.equal(outcome.retrievability, null, '首次复习没有 R');
  assert.equal(next.reps, 1);
  assert.equal(next.lapses, 0);
});

test('review 首次评分为 Easy 时，稳定性高于先验；Again 时低于先验', () => {
  const mk = () => createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const easy = review(mk(), 4, { now: new Date('2026-01-01T00:00:00Z') });
  const again = review(mk(), 1, { now: new Date('2026-01-01T00:00:00Z') });
  assert.ok(easy.card.stability > 2);
  assert.ok(again.card.stability < 2);
  assert.ok(again.card.stability > 0);
});

test('review 首次评分保留先验难度：难词评 Good 仍比易词难', () => {
  const hard = review(createCard({ initial_stability: 2, initial_difficulty: 8 }, new Date('2026-01-01T00:00:00Z')), 3, {
    now: new Date('2026-01-01T00:00:00Z'),
  });
  const easyWord = review(createCard({ initial_stability: 2, initial_difficulty: 2 }, new Date('2026-01-01T00:00:00Z')), 3, {
    now: new Date('2026-01-01T00:00:00Z'),
  });
  assert.ok(hard.card.difficulty > easyWord.card.difficulty);
});

test('firstStability 在 Good 处退化为标准 FSRS', () => {
  assert.ok(Math.abs(firstStability(initStability(3), 3) - initStability(3)) < 1e-9);
});

test('firstDifficulty 无先验时退化为标准初始化', () => {
  assert.equal(firstDifficulty(undefined, 3), initDifficulty(3));
  assert.equal(firstDifficulty(null, 2), initDifficulty(2));
});

test('review 第二次：产生 R，间隔随稳定性增长', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 3, { now: new Date('2026-01-01T00:00:00Z') });
  const c2 = review(c1.card, 3, { now: new Date('2026-01-03T00:00:00Z') });
  assert.ok(c2.outcome.retrievability > 0 && c2.outcome.retrievability < 1);
  assert.ok(c2.outcome.intervalDays >= 1);
  assert.ok(c2.card.stability > 0);
});

test('review：Again 增加 lapses', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 3, { now: new Date('2026-01-01T00:00:00Z') });
  const c2 = review(c1.card, 1, { now: new Date('2026-01-20T00:00:00Z') });
  assert.equal(c2.card.lapses, 1);
});

test('review：逾期太久时 needsReview 为 true', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 3, { now: new Date('2026-01-01T00:00:00Z') });
  const late = review(c1.card, 3, { now: new Date('2026-03-01T00:00:00Z') });
  assert.equal(late.outcome.needsReview, true);
});

test('simulate：间隔整体递增（除遗忘）', () => {
  const card = createCard({ initial_stability: 2, initial_difficulty: 3.4 }, new Date('2026-01-01T00:00:00Z'));
  const steps = simulate(card, [3, 3, 3, 3], { now: new Date('2026-01-01T00:00:00Z') });
  assert.equal(steps.length, 4);
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i].intervalDays >= steps[i - 1].intervalDays, '相同评分下间隔不应缩短');
  }
});

test('simulate：Again 会让下一次间隔明显缩短', () => {
  const card = createCard({ initial_stability: 2, initial_difficulty: 3.4 }, new Date('2026-01-01T00:00:00Z'));
  const good = simulate(card, [3, 3, 3, 3], { now: new Date('2026-01-01T00:00:00Z') });
  const fail = simulate(card, [3, 3, 1, 3], { now: new Date('2026-01-01T00:00:00Z') });
  assert.ok(fail[3].intervalDays < good[3].intervalDays);
});
