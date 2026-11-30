/**
 * 学习会话：把「出题 → 作答 → 评分 → 更新状态」串成闭环。
 *
 * 与终端无关：暴露 start / current / answer 三个纯逻辑入口，
 * 交互层（cli.js）只负责渲染与读键。这样才能对流程本身写测试。
 *
 * 一个会话里学习步骤会产生分钟级到期的卡，它们被排回队尾；
 * 若排到时还没到期，会话进入「等待」状态而不是空转。
 */

import { createCard, review, retrievability, MINUTE } from './fsrs.js';
import { buildQueue, isDue } from './queue.js';
import { saveState, appendHistory, cardKey } from './deck.js';

const DAY = 86400000;

/** 评分档：1=Again 2=Hard 3=Good 4=Easy */
export const GRADE = Object.freeze({ AGAIN: 1, HARD: 2, GOOD: 3, EASY: 4 });

export const GRADE_LABEL = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

/**
 * production 卡（产出造句）的解锁门槛。
 *
 * 为什么需要门槛：产出是「生成」而非「再认」，认知负荷远高于 recall。
 * 在还没记住这个词的时候要求造句，只会产出一堆错误句子并被强化。
 * prompts/20 写的是「留到 stability ≥ 1d 之后」，这里把它落成代码。
 *
 * 两个条件同时满足才解锁：
 *  - 同义项的 recall 卡已毕业（state === 'review'）——先认得，再产出；
 *  - 该 recall 卡的 S ≥ 1 天——刚毕业的卡 S 可能只有 0.4 天。
 *
 * 没有同义项 recall 状态时不解锁：无从判断学习者是否已认得这个词。
 */
export const PRODUCTION_MIN_STABILITY = 1;

/** 同义项的 recall 状态键 */
function recallKeyOf(item) {
  return cardKey(item.entry.headword, item.sense_id, 'recall');
}

/**
 * 一张卡在 `now` 时刻的「当前间隔」（天）。
 *
 * 复习卡：due − lastReview 就是这一轮排定的间隔。
 * 学习卡：间隔是分钟级的，换算成天；没答过则为 0。
 * 这个值要写进 revlog 的 lastIvl 字段——Anki 用它算「这次比上次长了多少」。
 */
export function intervalDaysOf(card, now = new Date()) {
  return intervalSpanOf(card).days;
}

/**
 * 上一次排定的间隔，同时给出天与分钟。
 *
 * revlog 的 lastIvl 按 Anki 规则「正数=天、负数=秒」编码，所以判定时
 * 必须知道这个间隔是复习卡的天级间隔还是学习卡的分钟级间隔。
 * @returns {{days: number, minutes: number}}
 */
export function intervalSpanOf(card) {
  if (!card?.lastReview || !card?.due) return { days: 0, minutes: 0 };
  const ms = new Date(card.due).getTime() - new Date(card.lastReview).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return { days: 0, minutes: 0 };
  return { days: ms / DAY, minutes: ms / MINUTE };
}

/**
 * 判断一张题卡此刻是否可出。
 * @param {object} item        joinDeck 产出的题目卡项
 * @param {Map<string, object>} states  key → 最新 SRS 状态
 * @returns {{allowed: boolean, reason: string|null}}
 */
export function isUnlocked(item, states) {
  if (item.type !== 'production') return { allowed: true, reason: null };

  const recall = states.get(recallKeyOf(item));
  if (!recall) {
    return { allowed: false, reason: '需先学完同义项的 recall 卡' };
  }
  if (recall.state !== 'review') {
    return { allowed: false, reason: 'recall 尚未毕业' };
  }
  if (!(recall.stability >= PRODUCTION_MIN_STABILITY)) {
    return {
      allowed: false,
      reason: `recall 的 S=${Number(recall.stability).toFixed(2)}d，需达到 ${PRODUCTION_MIN_STABILITY}d`,
    };
  }
  return { allowed: true, reason: null };
}

/**
 * 为题目卡取当前状态；没有就用词条 srs_seed 新建。
 * 同一词的多张卡共用 srs_seed 作起点，之后各自独立演化。
 */
export function ensureState(item, now = new Date()) {
  if (item.card) return item.card;
  const seed = item.entry?.memory?.srs_seed;
  if (!seed) {
    throw new Error(`词条 ${item.entry?.headword} 缺少 memory.srs_seed，无法建立复习状态`);
  }
  return createCard(seed, now);
}

/**
 * 开启会话。
 *
 * 入队前先过滤掉未解锁的卡（目前只有 production）。这一步必须发生在
 * buildQueue 之前：否则未解锁的 production 会占掉 maxNew 的名额，
 * 把真正该学的新卡挤到 backlog 里。
 */
export function startSession(items, opts = {}) {
  const {
    now = new Date(),
    maxNew = 10,
    maxReview = 60,
    desiredRetention,
    /**
     * 学习步骤的处理方式：
     *  'honor'    如实等待（真到 10 分钟后再练），适合真实使用
     *  'compress' 立刻重练（状态仍按 10 分钟记，但本会话内先练），适合演示/批量
     */
    learningWait = 'honor',
  } = opts;

  // 解锁判定要看「已存的状态 + 本会话内可能刚毕业的卡」，所以先建 resolve 前的状态表
  const knownStates = new Map();
  for (const it of items) {
    if (it.card) knownStates.set(it.key, it.card);
  }

  const locked = [];
  const eligible = [];
  for (const it of items) {
    const { allowed, reason } = isUnlocked(it, knownStates);
    if (allowed) eligible.push(it);
    else locked.push({ key: it.key, headword: it.entry?.headword, sense_id: it.sense_id, type: it.type, reason });
  }

  const { queue, stats } = buildQueue(eligible, { now, maxNew, maxReview, desiredRetention });

  return {
    startedAt: now,
    learningWait,
    queue: queue.map((it) => ({ ...it, resolved: ensureState(it, now), repeatAt: null })),
    stats: { ...stats, locked: locked.length },
    /** 因门槛未解锁的卡，供 CLI 提示。不是错误，是设计上的推迟。 */
    locked,
    /** 未解锁卡的原始 item，会话中途解锁时需要重新入队 */
    lockedItems: new Map(locked.map((l) => [l.key, items.find((it) => it.key === l.key)])),
    log: [],
    /** 已落盘到第几条 `log`；逐题落盘用它避免重复追加历史 */
    loggedThrough: 0,
    cursor: 0,
    /** key → 最新 SRS 状态，供持久化使用 */
    states: new Map(),
  };
}

/**
 * 当前该答的卡。
 * @param {object} session
 * @param {Date} [now]
 * @returns {{item: object|null, waitingMs: number}}
 *   item 为 null 时：waitingMs > 0 表示队首卡还没到期（稍后回来）；
 *   waitingMs === 0 表示会话已结束。
 */
export function current(session, now = new Date()) {
  const item = session.queue[session.cursor];
  if (!item) return { item: null, waitingMs: 0 };
  if (item.repeatAt && item.repeatAt.getTime() > now.getTime()) {
    if (session.learningWait === 'compress') return { item, waitingMs: 0, compressed: true };
    return { item: null, waitingMs: item.repeatAt.getTime() - now.getTime() };
  }
  return { item, waitingMs: 0 };
}

/** 剩余题量（不含未到期的重练卡） */
export function remaining(session) {
  return Math.max(0, session.queue.length - session.cursor);
}

/**
 * 作答一张卡，返回新的会话（不改入参）。
 * @param {object} session
 * @param {1|2|3|4} grade
 * @param {{now?: Date, elapsedMs?: number}} [opts]
 *   elapsedMs 是这张卡的实际作答耗时（毫秒），会写进历史并最终成为
 *   Anki 的 `revlog.time`。缺省（如测试、批量脚本）则记 null，导出时写 0。
 */
export function answer(session, grade, opts = {}) {
  const { now = new Date(), elapsedMs = null } = opts;
  const { item } = current(session, now);
  if (!item) throw new Error('当前没有可作答的卡片');

  /** 作答前的卡：历史记录要用它算「上一次间隔」与复习类型 */
  const before = item.resolved;
  const result = review(before, grade, { now });
  const card = result.card;
  const prevSpan = intervalSpanOf(before);

  const entry = {
    key: item.key,
    headword: item.entry.headword,
    type: item.type,
    sense_id: item.sense_id,
    grade,
    at: now,
    due: card.due,
    phase: result.outcome.phase,
    graduated: result.outcome.graduated ?? false,
    relearning: result.outcome.relearning ?? false,
    intervalDays: result.outcome.intervalDays,
    intervalMinutes: result.outcome.intervalMinutes ?? null,
    stability: card.stability,
    difficulty: card.difficulty,
    state: card.state,
    step: card.step ?? null,
    // 以下用于还原 Anki 的 revlog：上一次间隔（天/分钟两种刻度）、
    // 作答前的状态与是否为新卡、作答前是否处于重学循环
    prevIntervalDays: prevSpan.days,
    prevIntervalMinutes: prevSpan.minutes,
    stateBefore: before?.state ?? null,
    newBefore: (before?.reps ?? 0) === 0,
    relearnBefore: before?.relearn ?? false,
    stabilityBefore: before?.stability ?? null,
    /** 作答前的遗忘次数；stats 用它判断「这张卡是不是刚刚跨过顽固阈值」 */
    lapsesBefore: before?.lapses ?? 0,
    lapses: card.lapses ?? 0,
    /** 作答耗时（毫秒）；无交互来源时为 null，导出写 0 */
    elapsedMs: Number.isFinite(elapsedMs) && elapsedMs >= 0 ? Math.round(elapsedMs) : null,
  };

  const queue = [...session.queue];
  queue[session.cursor] = { ...item, resolved: card, card, repeatAt: null };

  // 学习阶段：分钟级到期的卡排回队尾，本会话内重练
  if (card.state === 'learning' && card.due.getTime() > now.getTime()) {
    queue.push({ ...item, resolved: card, card, repeatAt: card.due });
  }

  const states = new Map(session.states);
  states.set(item.key, card);

  // 本卡毕业可能刚好解锁别的卡（recall 毕业且 S ≥ 1d → 同义项 production）。
  // 必须重新判一次：startSession 时它还没解锁，被过滤掉了。
  const locked = [];
  const unlockedNow = [];
  for (const lk of session.locked ?? []) {
    const candidate = session.lockedItems?.get(lk.key);
    if (!candidate) continue;
    const { allowed, reason } = isUnlocked(candidate, states);
    if (allowed) {
      queue.push({ ...candidate, resolved: ensureState(candidate, now), repeatAt: null, unlockedBy: item.key });
      unlockedNow.push(lk.key);
    } else {
      locked.push({ ...lk, reason });
    }
  }

  return {
    ...session,
    queue,
    states,
    log: [...session.log, entry],
    cursor: session.cursor + 1,
    locked,
    /** 本次作答新解锁的 key（单次增量，非累计）。调用方可自行累加。 */
    unlockedNow,
  };
}

/**
 * 一条作答记录 → 历史行（写进 `data/history/<key>.jsonl` 的形状）。
 *
 * 单独抽出来是因为它有两个调用方：会话结束时的整体落盘，以及逐题落盘。
 * 两处字段必须完全一致，否则同一个 `revlog` 在崩溃恢复前后会长得不一样。
 */
export function historyRecordOf(e) {
  return {
    at: e.at instanceof Date ? e.at.toISOString() : e.at,
    headword: e.headword,
    type: e.type,
    sense_id: e.sense_id,
    grade: e.grade,
    stateBefore: e.stateBefore ?? null,
    state: e.state,
    newBefore: e.newBefore ?? false,
    relearnBefore: e.relearnBefore ?? false,
    stabilityBefore: e.stabilityBefore ?? null,
    lapsesBefore: e.lapsesBefore ?? 0,
    lapses: e.lapses ?? 0,
    stability: e.stability,
    difficulty: e.difficulty,
    prevIntervalDays: e.prevIntervalDays ?? 0,
    prevIntervalMinutes: e.prevIntervalMinutes ?? 0,
    intervalDays: e.intervalDays,
    intervalMinutes: e.intervalMinutes ?? null,
    due: e.due instanceof Date ? e.due.toISOString() : e.due,
    graduated: e.graduated ?? false,
    relearning: e.relearning ?? false,
    elapsedMs: e.elapsedMs ?? null,
  };
}

/**
 * 逐题落盘：只写「上一次落盘之后新增的那几条」。
 *
 * 为什么不能只在会话结束时写一次：学习会话动辄几十分钟，中途关窗口、断网、
 * 笔记本没电都很常见。整体落盘意味着这些作答**全部**丢失——既没进状态，
 * 也没进历史。而历史是 append-only 的既有承诺（见 deck.js），承诺的前提是
 * 每答完一张就已经落盘。
 *
 * 状态写可以重复（同一 key 以最后一次为准，写多遍结果相同），
 * 历史不能重复（每行都是一次真实作答，重复追加会让 revlog 与保留率失真）。
 * 所以用 `loggedThrough` 记「已落盘到第几条」，只追加后面的。
 *
 * @param {object} session
 * @param {string} stateDir
 * @param {{historyDir?: string|null}} [opts]
 * @returns {Promise<{session: object, keys: string[], history: number}>}
 *   返回新的 session（`loggedThrough` 推进）：调用方必须接住它，否则下一次
 *   会重复写历史。
 */
export async function recordAnswer(session, stateDir, opts = {}) {
  const { historyDir = null } = opts;
  const through = Number(session.loggedThrough ?? 0);
  const fresh = session.log.slice(through);
  if (fresh.length === 0) return { session, keys: [], history: 0 };

  // 同一 key 在这一批里可能被答多次（学习步骤），状态只写最终值：
  // 从后往前取第一条即可，因为 session.states 存的就是最新卡。
  const keys = [];
  const seen = new Set();
  for (const e of fresh) {
    if (seen.has(e.key)) continue;
    seen.add(e.key);
    const card = session.states.get(e.key);
    if (!card) continue;
    await saveState(stateDir, e.key, card, {
      headword: e.headword,
      type: e.type,
      sense_id: e.sense_id,
    });
    keys.push(e.key);
  }

  let history = 0;
  if (historyDir) {
    for (const e of fresh) {
      await appendHistory(historyDir, e.key, historyRecordOf(e));
      history++;
    }
  }

  return { session: { ...session, loggedThrough: session.log.length }, keys, history };
}

/**
 * 把会话中的最新状态写入存储，并把尚未落盘的作答追加进历史。
 *
 * 会话结束时的兜底调用：正常情况下每答一张就已经 `recordAnswer` 过，
 * 这里只会补上「最后几张还没落盘」的（例如调用方没有逐题落盘的脚本）。
 *
 * @param {object} session
 * @param {string} stateDir
 * @param {{historyDir?: string}} [opts] 传 null/缺省则不记历史
 * @returns {Promise<{keys: string[], history: number}>}
 */
export async function persistSession(session, stateDir, opts = {}) {
  const { historyDir = null } = opts;
  const through = Number(session.loggedThrough ?? 0);
  const pending = session.log.slice(through);

  // 状态：把所有已知的最新卡都写一遍（幂等），这样即便逐题落盘被跳过，
  // 会话结束时状态也不会缺。
  const written = [];
  for (const [key, card] of session.states) {
    const item = session.queue.find((q) => q.key === key);
    if (!item) continue;
    await saveState(stateDir, key, card, {
      headword: item.entry.headword,
      type: item.type,
      sense_id: item.sense_id,
    });
    written.push(key);
  }

  let historyCount = 0;
  if (historyDir) {
    for (const e of pending) {
      await appendHistory(historyDir, e.key, historyRecordOf(e));
      historyCount++;
    }
  }

  return { keys: written, history: historyCount };
}

/** 会话小结 */
export function summary(session) {
  const byGrade = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const byState = { learning: 0, review: 0 };
  let graduated = 0;
  let relearned = 0;

  for (const e of session.log) {
    byGrade[e.grade] = (byGrade[e.grade] ?? 0) + 1;
    byState[e.state] = (byState[e.state] ?? 0) + 1;
    if (e.graduated) graduated++;
    if (e.relearning) relearned++;
  }

  return {
    answered: session.log.length,
    uniqueCards: new Set(session.log.map((e) => e.key)).size,
    byGrade,
    byState,
    graduated,
    relearned,
    accuracy:
      session.log.length === 0
        ? null
        : session.log.filter((e) => e.grade >= 3).length / session.log.length,
  };
}

/** 会话中最早的「未来到期」距离（毫秒）；没有则 null */
export function nextDueIn(session, now = new Date()) {
  let soonest = null;
  for (const it of session.queue.slice(session.cursor)) {
    if (!it.resolved?.due) continue;
    const ms = new Date(it.resolved.due).getTime() - now.getTime();
    if (ms > 0 && (soonest === null || ms < soonest)) soonest = ms;
  }
  return soonest;
}

/** 毫秒 → 便于显示的短文本 */
export function humanizeMs(ms) {
  if (ms == null) return '—';
  const min = Math.round(ms / MINUTE);
  if (min < 60) return `${min} 分钟`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} 小时`;
  return `${Math.round(hours / 24)} 天`;
}

export { MINUTE, DAY, retrievability, isDue };
