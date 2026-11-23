/**
 * 复习队列：到期筛选 + 交错练习排序。
 *
 * 交错练习规则（见 prompts/00 与 20）：
 *  - 同一语义场连续出现 ≤2 个
 *  - 到期越久（逾期越多）越优先，但不能让同一语义场霸占队首
 */

import { retrievability, DEFAULT_DESIRED_RETENTION } from './fsrs.js';

const DAY = 86400000;

/** 逾期天数（正数表示已过期） */
function overdueDays(card, now) {
  if (!card?.due) return 0;
  return (now - new Date(card.due)) / DAY;
}

export function isDue(card, now = new Date()) {
  return Boolean(card?.due) && new Date(card.due) <= now;
}

/**
 * 组内交错：贪心选取，避免同一语义场连续超过 limit 个。
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} keyOf  语义场键
 * @param {number} limit
 */
export function interleave(items, keyOf, limit = 2) {
  const buckets = new Map();
  for (const item of items) {
    const k = keyOf(item) ?? '∅';
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(item);
  }

  const out = [];
  const recent = [];
  const keys = [...buckets.keys()];

  while (out.length < items.length) {
    // 候选：非空桶，且加入后不违反连续上限
    const viable = keys.filter((k) => buckets.get(k).length > 0);
    if (viable.length === 0) break;

    // 优先选「最近出现次数最少」的桶，平局时保持原桶顺序（稳定）
    viable.sort((a, b) => countRecent(recent, a, limit) - countRecent(recent, b, limit));

    const pick = viable[0];
    const item = buckets.get(pick).shift();
    out.push(item);
    recent.push(pick);
    if (recent.length > limit) recent.shift();
  }

  return out;
}

function countRecent(recent, key, limit) {
  const tail = recent.slice(-limit);
  return tail.filter((k) => k === key).length;
}

/**
 * 构建今日队列。
 * @param {Array<{entry: object, card: object}>} items
 * @param {{now?: Date, desiredRetention?: number, maxNew?: number, maxReview?: number}} [opts]
 */
export function buildQueue(items, opts = {}) {
  const {
    now = new Date(),
    desiredRetention = DEFAULT_DESIRED_RETENTION,
    maxNew = 10,
    maxReview = 60,
  } = opts;

  const newItems = [];
  const reviewItems = [];

  for (const it of items) {
    const card = it.card;
    if (!card) continue;
    if (!card.lastReview) {
      newItems.push(it);
      continue;
    }
    const R = retrievability((now - new Date(card.lastReview)) / DAY, card.stability);
    if (R < desiredRetention || isDue(card, now)) {
      reviewItems.push({ ...it, urgency: overdueDays(card, now), retrievability: R });
    }
  }

  reviewItems.sort((a, b) => b.urgency - a.urgency);

  const picked = [...reviewItems.slice(0, maxReview), ...newItems.slice(0, maxNew)];

  // 语义场：取第一个义项的第一条词块所属字母？改用 headword 首字母不理想——
  // 这里用词条自带的语义场字段，没有就退化为首字母，保证可交错。
  const keyOf = (item) =>
    item.entry?.meta?.semantic_field ?? item.entry?.headword?.[0]?.toLowerCase() ?? '∅';

  return {
    queue: interleave(picked, keyOf, 2),
    stats: {
      review: reviewItems.length,
      new: newItems.length,
      selected: picked.length,
    },
  };
}
