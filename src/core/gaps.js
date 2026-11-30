/**
 * 缺口扫描：找出「被引用却查不到」的词，给下一批选词用。
 *
 * 这个需求已经连着出现了几十批：每次挑下一批的词，都是先临时写个脚本扫一遍
 * `memory.contrast[].with`、`memory.network.*`、`pos_forms`，看哪些词被反复
 * 提到但 `data/entries/` 里没有建档。临时脚本的坏处不是麻烦，是**每次口径都会
 * 微妙地不同**——上批算了 network，这批忘了算；上批按出现次数排，这批按字母排。
 *
 * 所以把它做成纯函数：
 *
 *   scanGaps(corpus) → {
 *     missing: [{ word, count, score, from: string[], sources: {contrast, network, cards} }],
 *     orphanEntries: [],     // 有词条没题库
 *     orphanCardSets: [],    // 有题库没词条
 *     contrastAsymmetry: [], // 两边都建档但回指缺失
 *   }
 *
 * 排序规则固定（见 compareGaps）：contrast 次数降序 → network 次数降序 →
 * 总引用次数降序 → 词头字母序。加权分只在 `score` 字段里供展示，不参与排序：
 * 加法权重无法保证「只要被 contrast 引用过就优先」，细节见 scoreOf 上方注释。
 */

import { checkContrastSymmetry } from '../validate.js';

/** 收集一个词条里被引用到的词（不含它自己） */
function referencesOf(entry) {
  const headword = String(entry?.headword ?? '').trim().toLowerCase();
  const out = [];

  const push = (word, source) => {
    const w = String(word ?? '').trim().toLowerCase();
    if (!w || w === headword) return;
    // 只收单词或短语，避免把整句说明当词条
    if (w.length > 40) return;
    // 中文概念（如把「该死的」「野心」当作误译对照）不是待建的英文词头。
    // 这类条目是有意为之：它辨析的是「中文这个词被误当英文对应词」的情形。
    // 混进缺口列表会让「需补 1900 个词」里大半是中文，把报告彻底稀释。
    if (!/^[a-z][a-z'’.\- ]*$/.test(w)) return;
    out.push({ word: w, source });
  };

  for (const c of entry?.memory?.contrast ?? []) push(c?.with, 'contrast');

  const net = entry?.memory?.network ?? {};
  for (const key of ['synonyms', 'antonyms', 'hyponyms', 'derivatives']) {
    for (const w of net?.[key] ?? []) push(w, 'network');
  }

  return out;
}

/**
 * 引用权重：**只用于展示**，不参与排序。
 *
 * 早先用「加权分」排序（contrast 3 分 / network 1 分），但加法做不到它想做的事：
 * `contrast×1` 与 `network×3` 得分相同，而 6 次 network 引用（6 分）会压过
 * 1 次 contrast + 3 次 network（6 分，再按次数排）。实测 1915 个缺档词里
 * 1813 个只有 network 引用，于是每一批选走的大多是软缺口，
 * 真正断了辨析链的硬缺口一直排在后面。
 *
 * 现在排序改成**字典序**（见 compareGaps）：先比 contrast 次数，再比 network 次数。
 * 一个词的 contrast 引用哪怕只有 1 次，也永远排在零 contrast 的词前面——
 * 这才是「硬缺口优先」应有的含义。
 */
const SOURCE_WEIGHT = { contrast: 3, network: 1 };

/** 加权分：仅作展示（便于人读「这个词有多重」），排序不再用它 */
function scoreOf(sources) {
  let score = 0;
  for (const [k, n] of Object.entries(sources)) score += (SOURCE_WEIGHT[k] ?? 1) * n;
  return score;
}

/**
 * 缺档词的排序：硬缺口优先。
 *
 *  1. contrast 引用次数降序——不建档就会一直产生对称性警告、查询断链；
 *  2. network 引用次数降序——只是「顺便提过」，软缺口；
 *  3. 总引用次数降序；
 *  4. 词头字母序，保证输出稳定可 diff。
 */
export function compareGaps(a, b) {
  const ca = a.sources?.contrast ?? 0;
  const cb = b.sources?.contrast ?? 0;
  if (ca !== cb) return cb - ca;

  const na = a.sources?.network ?? 0;
  const nb = b.sources?.network ?? 0;
  if (na !== nb) return nb - na;

  if (a.count !== b.count) return b.count - a.count;
  return a.word.localeCompare(b.word);
}

/**
 * @param {{entries: object[], cardSets: Map<string, object>, stats?: object}} corpus
 * @returns {{
 *   missing: Array<{word: string, count: number, from: string[], sources: Record<string, number>}>,
 *   orphanEntries: string[],
 *   orphanCardSets: string[],
 *   contrastAsymmetry: Array<{path: string, msg: string}>,
 *   totalEntries: number,
 *   totalReferences: number,
 * }}
 */
export function scanGaps(corpus) {
  const entries = Array.isArray(corpus?.entries) ? corpus.entries : [];
  const cardSets = corpus?.cardSets instanceof Map ? corpus.cardSets : new Map();

  const known = new Set(entries.map((e) => String(e?.headword ?? '').trim().toLowerCase()).filter(Boolean));

  /** word → { count, from:Set, sources:{} } */
  const acc = new Map();
  let totalReferences = 0;

  for (const entry of entries) {
    const from = String(entry?.headword ?? '').trim();
    for (const { word, source } of referencesOf(entry)) {
      totalReferences++;
      if (!acc.has(word)) acc.set(word, { count: 0, from: new Set(), sources: {} });
      const rec = acc.get(word);
      rec.count++;
      rec.from.add(from);
      rec.sources[source] = (rec.sources[source] ?? 0) + 1;
    }
  }

  const missing = [...acc.entries()]
    .filter(([word]) => !known.has(word))
    .map(([word, rec]) => ({
      word,
      count: rec.count,
      score: scoreOf(rec.sources),
      from: [...rec.from].sort(),
      sources: rec.sources,
    }))
    .sort(compareGaps);

  const cardSetWords = new Set([...cardSets.keys()].map((h) => String(h).trim().toLowerCase()));
  const orphanEntries = entries
    .map((e) => String(e?.headword ?? '').trim())
    .filter((h) => h && !cardSetWords.has(h.toLowerCase()));
  const orphanCardSets = [...cardSets.keys()].filter((h) => !known.has(String(h).trim().toLowerCase()));

  const symmetry = entries.length > 1 ? checkContrastSymmetry(entries) : { warnings: [] };

  return {
    missing,
    orphanEntries: orphanEntries.sort(),
    orphanCardSets: orphanCardSets.sort(),
    contrastAsymmetry: symmetry.warnings,
    totalEntries: entries.length,
    totalReferences,
  };
}

/** 「建议下一批」：按现有排序取前 N，并给出它被谁引用 */
export function suggestNext(gaps, limit = 9) {
  return (gaps?.missing ?? []).slice(0, Math.max(0, limit)).map((g) => ({
    ...g,
    hint: `被 ${g.from.slice(0, 4).join('、')}${g.from.length > 4 ? ` 等 ${g.from.length} 个词` : ''} 引用`,
  }));
}
