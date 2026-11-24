/**
 * 复习队列：到期筛选 + 交错练习排序。
 *
 * 交错练习规则（见 prompts/00 与 20）：
 *  - 同一语义场连续出现 ≤2 个
 *  - 到期越久（逾期越多）越优先，但不能让同一语义场霸占队首
 *
 * 队列单位是「题目卡」而非词条：同一词的三张卡各有独立遗忘曲线，
 * 到期时间不同，各自排队。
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
 * 桶内均匀铺开：把同一个语义场里的题目卡按次级键（词头）打散。
 *
 * 不能用「避开上一张」的贪心——4 张 deal + 1 张 discount 时，贪心会把 discount
 * 太早用掉，尾部剩 3 张 deal 连着刷。改成按比例定位：每个词头的一组占据
 * (i + 0.5) / count 这个分数位置，全排序后名额多的一组自然被其它组隔开。
 *
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} keyOf
 */
function spreadBy(items, keyOf) {
  const groups = new Map();
  for (const it of items) {
    const k = keyOf(it);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }

  const slots = [];
  let order = 0;
  for (const list of groups.values()) {
    list.forEach((it, i) => {
      slots.push({ it, pos: (i + 0.5) / list.length, order, i });
    });
    order++;
  }

  slots.sort((a, b) => a.pos - b.pos || a.order - b.order || a.i - b.i);
  return slots.map((s) => s.it);
}

/**
 * 组内交错：贪心选取，避免同一语义场连续超过 limit 个。
 *
 * 二级约束 `itemKeyOf`：同一语义场内部也要错开词头。初始词库往往只有一个
 * 语义场（bargain/deal/discount 都是 money and trade），此时按场交错无能为力，
 * 会出现「同一个词的 4 张卡连着刷」——那是集中练习，效果比交错差。
 *
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} keyOf  语义场键
 * @param {number} limit
 * @param {(item: T) => string} [itemKeyOf]  次级键（通常为词头）
 */
export function interleave(items, keyOf, limit = 2, itemKeyOf = null) {
  const buckets = new Map();
  for (const item of items) {
    const k = keyOf(item) ?? '∅';
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(item);
  }

  // 桶内先按词头铺开，外层再按语义场轮转
  if (itemKeyOf) {
    for (const [k, list] of buckets) buckets.set(k, spreadBy(list, itemKeyOf));
  }

  const out = [];
  const recent = [];
  const keys = [...buckets.keys()];
  const total = new Map(keys.map((k) => [k, buckets.get(k).length]));

  while (out.length < items.length) {
    const viable = keys.filter((k) => buckets.get(k).length > 0);
    if (viable.length === 0) break;

    // 选桶规则（按优先级）：
    //  1. 已连续出现 limit 次的桶靠后，避免同一场霸屏；
    //  2. 剩余比例最高者优先——按场的大小**成比例**分配名额。
    //
    // 只用「最近出现次数最少」是不够的：那等于每个场平分名额，于是只有 1 个词的场
    // （shelf / corridor）和一个有 23 张卡的场拿一样多，实测 10 张里 shelf 3 张、
    // bargain 0 张——同一个词连着刷正是交错要避免的集中练习。
    const blocked = (k) => (countRecent(recent, k, limit) >= limit ? 1 : 0);
    const share = (k) => buckets.get(k).length / total.get(k);

    viable.sort(
      (a, b) =>
        blocked(a) - blocked(b) ||
        share(b) - share(a) ||
        countRecent(recent, a, limit) - countRecent(recent, b, limit) ||
        keys.indexOf(a) - keys.indexOf(b),
    );

    const pick = viable[0];
    out.push(buckets.get(pick).shift());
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
 * 语义场键：顶层 semantic_field 是唯一正式来源（见 schema），
 * 旧数据的 memory/meta 位置仅作兼容，最后退化为词头首字母。
 */
export function fieldKey(item) {
  const field =
    item?.entry?.semantic_field ??
    item?.entry?.memory?.semantic_field ??
    item?.entry?.meta?.semantic_field ??
    item?.entry?.headword?.[0]?.toLowerCase();
  return field ?? '∅';
}

/** 次级交错键：同一语义场里错开词头，避免同一个词连着刷几张卡。 */
export function headwordKey(item) {
  return item?.entry?.headword ?? '∅';
}

/**
 * 构建今日队列。
 * @param {Array<{entry: object, card: object, key?: string}>} items  单位是题目卡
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

    // 从未作答过 → 新卡
    if (!card || !card.lastReview) {
      newItems.push(it);
      continue;
    }

    // 学习阶段的卡：只看 due（分钟级），没有可比的 R
    if (card.state === 'learning') {
      if (isDue(card, now)) reviewItems.push({ ...it, urgency: overdueDays(card, now) });
      continue;
    }

    const R = retrievability((now - new Date(card.lastReview)) / DAY, card.stability);
    if (R < desiredRetention || isDue(card, now)) {
      reviewItems.push({ ...it, urgency: overdueDays(card, now), retrievability: R });
    }
  }

  reviewItems.sort((a, b) => b.urgency - a.urgency);

  // 先交错再截断。
  //
  // 反过来会出真问题：新卡按文件顺序排列，slice 会整批切走同一个语义场的卡。
  // 实测 19 张新卡里前 10 张全是 money and trade，另一个场的 shelf 一张没进队——
  // 而跨场交错本来正是为了防这个。截断放在交错之前，等于把交错挡在门外。
  const orderedReviews = interleave(reviewItems, fieldKey, 2, headwordKey);
  const orderedNew = interleave(newItems, fieldKey, 2, headwordKey);

  const picked = [...orderedReviews.slice(0, maxReview), ...orderedNew.slice(0, maxNew)];

  return {
    queue: interleave(picked, fieldKey, 2, headwordKey),
    stats: {
      review: reviewItems.length,
      new: newItems.length,
      selected: picked.length,
      /** 因上限被推迟的量，提示用户「今天还不完」 */
      backlog: Math.max(0, reviewItems.length - maxReview) + Math.max(0, newItems.length - maxNew),
    },
  };
}
