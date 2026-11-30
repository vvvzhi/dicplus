/**
 * 题库覆盖度报告。
 *
 * 校验器只保证「有了的卡是对的」，不回答「该有的卡有没有」。这两件事要分开：
 * 一条缺卡若报成 warning，就会把所有旧数据一起打成告警（前两批有 85 个义项
 * 没有搭配卡），warning 立刻失去信息量，`0 warning` 这条门槛也就废了。
 *
 * 所以缺卡不进校验，单独算一份报告：按义项列出 (recall, collocation, production)
 * 三格的缺口，能排序、能对比批次，但不阻断任何流程。什么时候补，由报告说了算。
 */

import { CARD_TYPES as TYPES } from './core/cardTypes.js';

/**
 * 单个词条的覆盖情况。
 *
 * @param {object} entry  词条（用 senses[].id）
 * @param {object} [set]  该词的题库；缺失时视为全部未覆盖
 * @returns {{headword: string, senses: Array<{id: string, types: string[], missing: string[]}>,
 *            complete: number, total: number}}
 */
export function coverageOf(entry, set) {
  const headword = typeof entry?.headword === 'string' ? entry.headword : '';
  const defaultSense = typeof set?.sense_id === 'string' ? set.sense_id : null;
  const cards = Array.isArray(set?.cards) ? set.cards : [];

  // sense → 已有题型
  const have = new Map();
  for (const c of cards) {
    if (!c || typeof c.type !== 'string') continue;
    const sense = typeof c.sense_id === 'string' ? c.sense_id : defaultSense;
    if (!sense) continue;
    if (!have.has(sense)) have.set(sense, new Set());
    have.get(sense).add(c.type);
  }

  const senses = (Array.isArray(entry?.senses) ? entry.senses : [])
    .map((s) => (typeof s?.id === 'string' ? s.id : null))
    .filter(Boolean)
    .map((id) => {
      const got = have.get(id) ?? new Set();
      return {
        id,
        types: TYPES.filter((t) => got.has(t)),
        missing: TYPES.filter((t) => !got.has(t)),
      };
    });

  return {
    headword,
    senses,
    complete: senses.filter((s) => s.missing.length === 0).length,
    total: senses.length,
  };
}

/**
 * 汇总整个库的覆盖度。
 *
 * @param {object[]} entries
 * @param {Map<string, object>} cardSets  headword → 题库
 * @returns {{
 *   words: Array<ReturnType<typeof coverageOf>>,
 *   byType: Record<string, {have: number, total: number}>,
 *   completeSenses: number, totalSenses: number,
 *   inCompleteWords: number,
 * }}
 */
export function coverageReport(entries, cardSets) {
  const words = (Array.isArray(entries) ? entries : []).map((e) =>
    coverageOf(e, cardSets?.get?.(e?.headword)),
  );

  const byType = Object.fromEntries(TYPES.map((t) => [t, { have: 0, total: 0 }]));
  let completeSenses = 0;
  let totalSenses = 0;

  for (const w of words) {
    for (const s of w.senses) {
      totalSenses += 1;
      if (s.missing.length === 0) completeSenses += 1;
      for (const t of TYPES) {
        byType[t].total += 1;
        if (s.types.includes(t)) byType[t].have += 1;
      }
    }
  }

  return {
    words,
    byType,
    completeSenses,
    totalSenses,
    inCompleteWords: words.filter((w) => w.senses.length > 0 && w.complete === w.total).length,
  };
}

/**
 * 缺得最多的义项（按缺失格数降序，同数按词头排序）。
 *
 * 补齐时先补这里：缺两格以上的义项连 active recall 之外的练习都没有，
 * 比「只差一张搭配卡」的义项更值得先做。
 *
 * @param {ReturnType<typeof coverageReport>} report
 * @param {{limit?: number}} [opts]
 */
export function worstSenses(report, opts = {}) {
  const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? opts.limit : Infinity;
  const rows = [];
  for (const w of report?.words ?? []) {
    for (const s of w.senses) {
      if (s.missing.length === 0) continue;
      rows.push({ headword: w.headword, sense: s.id, missing: s.missing, count: s.missing.length });
    }
  }
  rows.sort((a, b) => b.count - a.count || a.headword.localeCompare(b.headword));
  return rows.slice(0, limit);
}

export { TYPES as CARD_TYPES };
