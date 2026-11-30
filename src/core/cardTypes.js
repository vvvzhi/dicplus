/**
 * 三种题型的唯一定义：顺序、标识、中文名。
 *
 * 同一组常量此前散落在 apkg.js / coverage.js / stats.js / ui.js：
 * CARD_TYPES、TYPES、TYPE_ORDER、TYPE_LABEL 各写一遍。顺序尤其不能分叉——
 * Anki 用数组下标决定卡片 ord，stats 用同一顺序画图例；一旦哪份漏改，
 * 已导出的牌组会悄悄换卡型，而校验器看不出字节变化之外的问题。
 *
 * 这里只放「题型是什么」，不放调度解锁规则（session.js）、校验规则（validate.js）。
 */

export const CARD_TYPES = Object.freeze(['recall', 'collocation', 'production']);

export const TYPE_LABEL = Object.freeze({
  recall: '主动回忆',
  collocation: '搭配填空',
  production: '产出造句',
});

/** 供旧模块直接复用，避免再复制一份数组别名 */
export const TYPE_ORDER = CARD_TYPES;
