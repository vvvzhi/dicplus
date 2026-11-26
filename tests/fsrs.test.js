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

test('review 首次评分：进入学习阶段，不改动 S/D', () => {
  const card = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const { card: next, outcome } = review(card, 3, { now: new Date('2026-01-01T00:00:00Z') });
  // 首评只排 10 分钟后的学习步，S/D 保持先验不动
  assert.equal(next.state, 'learning');
  assert.equal(outcome.phase, 'learning');
  assert.equal(outcome.intervalMinutes, 10);
  assert.equal(next.stability, 2, '学习期不改 S');
  assert.equal(next.difficulty, 5, '学习期不改 D');
  assert.equal(next.reps, 1);
});

test('学习步骤：Good 走完步骤才毕业，毕业时按先验初始化 S', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 3, { now: c0.due });
  assert.equal(c1.card.state, 'learning', '第一步仍是 learning');
  assert.equal(c1.card.step, 1);

  const c2 = review(c1.card, 3, { now: c1.card.due });
  assert.equal(c2.card.state, 'review');
  assert.equal(c2.outcome.graduated, true);
  assert.equal(c2.card.stability, 2, 'Good 毕业时 S 等于先验');
  assert.ok(c2.outcome.intervalDays >= 1);
});

test('学习步骤：Easy 直接毕业，跳过剩余步骤', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const r = review(c0, 4, { now: c0.due });
  assert.equal(r.card.state, 'review');
  assert.equal(r.outcome.graduated, true);
  assert.ok(r.card.stability > 2, 'Easy 毕业应高于 Good 先验');
});

test('学习步骤：Again 打回第一步并计 lapse', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 3, { now: c0.due });
  const c2 = review(c1.card, 1, { now: c1.card.due });
  assert.equal(c2.card.state, 'learning');
  assert.equal(c2.card.step, 0);
  assert.equal(c2.outcome.intervalMinutes, 10);
  assert.equal(c2.card.lapses, 1);
});

test('学习步骤：Hard 留在当前步且间隔放宽 1.5 倍', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const r = review(c0, 2, { now: c0.due });
  assert.equal(r.card.state, 'learning');
  assert.equal(r.card.step, 0);
  assert.equal(r.outcome.intervalMinutes, 15);
});

test('学习步骤可通过选项覆盖（多步）', () => {
  const steps = [{ minutes: 1 }, { minutes: 10 }];
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const r1 = review(c0, 3, { now: c0.due, learningSteps: steps });
  assert.equal(r1.outcome.intervalMinutes, 1);
  const r2 = review(r1.card, 3, { now: r1.card.due, learningSteps: steps });
  assert.equal(r2.outcome.intervalMinutes, 10);
  assert.equal(r2.card.state, 'learning');
  const r3 = review(r2.card, 3, { now: r2.card.due, learningSteps: steps });
  assert.equal(r3.card.state, 'review');
});

test('成熟卡遗忘：回到重学步骤，而非给几天间隔', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  // 走到 review
  let cur = review(c0, 4, { now: c0.due }).card;
  assert.equal(cur.state, 'review');

  const lapse = review(cur, 1, { now: new Date('2026-02-15T00:00:00Z') });
  assert.equal(lapse.card.state, 'learning', '遗忘后应回到 learning');
  assert.equal(lapse.outcome.relearning, true);
  assert.equal(lapse.outcome.intervalMinutes, 10);
  assert.equal(lapse.card.lapses, 1);
  assert.ok(lapse.card.stability < cur.stability, '遗忘应降低稳定性');
});

test('firstStability 在 Good 处退化为标准 FSRS', () => {
  assert.ok(Math.abs(firstStability(initStability(3), 3) - initStability(3)) < 1e-9);
});

test('firstDifficulty 无先验时退化为标准初始化', () => {
  assert.equal(firstDifficulty(undefined, 3), initDifficulty(3));
  assert.equal(firstDifficulty(null, 2), initDifficulty(2));
});

test('毕业后的复习：产生 R，间隔随稳定性增长', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 4, { now: c0.due }); // Easy 直接毕业
  const c2 = review(c1.card, 3, { now: c1.card.due });
  assert.equal(c2.outcome.phase, 'review');
  assert.ok(c2.outcome.retrievability > 0 && c2.outcome.retrievability < 1);
  assert.ok(c2.outcome.intervalDays >= 1);
  assert.ok(c2.card.stability > 0);
});

test('review：Again 增加 lapses', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 3, { now: new Date('2026-01-01T00:00:00Z') });
  const c2 = review(c1.card, 1, { now: new Date('2026-01-02T00:00:00Z') });
  assert.equal(c2.card.lapses, 1);
});

test('relearn 标记：只有复习卡遗忘才置位，新卡 Again 不算重学', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  assert.equal(c0.relearn, false, '新卡不在重学循环');

  // 新卡第一次就 Again：lapses 会 +1，但它从没毕业过，不算重学
  const fresh = review(c0, 1, { now: c0.due });
  assert.equal(fresh.card.state, 'learning');
  assert.equal(fresh.card.lapses, 1);
  assert.equal(fresh.card.relearn, false);

  // Easy 毕业 → 进入 review，relearn 必须复位
  const grad = review(c0, 4, { now: c0.due });
  assert.equal(grad.card.state, 'review');
  assert.equal(grad.card.relearn, false);

  // 复习卡遗忘 → 进入重学循环
  const lapse = review(grad.card, 1, { now: new Date('2026-03-01T00:00:00Z') });
  assert.equal(lapse.card.relearn, true);
  assert.equal(lapse.outcome.relearning, true);

  // 重学里再按 Again 仍是重学
  const again = review(lapse.card, 1, { now: lapse.card.due });
  assert.equal(again.card.relearn, true);

  // 走完学习步骤才毕业 → 复位（默认 1 步，所以先 Good 到下一步再 Good 毕业）
  const step1 = review(again.card, 3, { now: again.card.due });
  assert.equal(step1.card.state, 'learning');
  assert.equal(step1.card.relearn, true, '重学循环里还没毕业时仍然是重学');
  const done = review(step1.card, 3, { now: step1.card.due });
  assert.equal(done.card.state, 'review');
  assert.equal(done.card.relearn, false);
});

test('review：逾期太久时 needsReview 为 true', () => {
  const c0 = createCard({ initial_stability: 2, initial_difficulty: 5 }, new Date('2026-01-01T00:00:00Z'));
  const c1 = review(c0, 4, { now: new Date('2026-01-01T00:00:00Z') });
  const late = review(c1.card, 3, { now: new Date('2026-03-01T00:00:00Z') });
  assert.equal(late.outcome.needsReview, true);
});

test('simulate：毕业前含分钟级步骤，毕业后间隔递增', () => {
  const card = createCard({ initial_stability: 2, initial_difficulty: 3.4 }, new Date('2026-01-01T00:00:00Z'));
  const steps = simulate(card, [3, 3, 3, 3], { now: new Date('2026-01-01T00:00:00Z') });
  assert.equal(steps.length, 4);
  assert.equal(steps[0].intervalMinutes, 10, '第一步是 10 分钟');
  assert.equal(steps[0].state, 'learning');
  assert.equal(steps[1].state, 'review', '第二步毕业');
  for (let i = 2; i < steps.length; i++) {
    assert.ok(steps[i].intervalDays >= steps[i - 1].intervalDays, '毕业后间隔不应缩短');
  }
});

test('simulate：遗忘会让下一次间隔明显缩短', () => {
  const card = createCard({ initial_stability: 2, initial_difficulty: 3.4 }, new Date('2026-01-01T00:00:00Z'));
  const good = simulate(card, [3, 3, 3, 3], { now: new Date('2026-01-01T00:00:00Z') });
  const fail = simulate(card, [3, 3, 1, 3], { now: new Date('2026-01-01T00:00:00Z') });
  assert.equal(fail[2].state, 'learning', 'Again 后回到 learning');
  assert.ok(fail[2].intervalDays < good[2].intervalDays);
});
