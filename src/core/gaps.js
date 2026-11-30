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
 * 排序规则固定：加权分降序 → 引用次数降序 → 词头字母序。
 * 加权分让 contrast 引用（硬缺口，会产生对称性警告）压过 network 引用（软缺口）。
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
 * 引用权重。
 *
 * `contrast` 与 `network` 的「缺」不是一回事：
 *  - `contrast` 写「我和 B 不同」，B 不建档就无法回指，会持续产生对称性警告，
 *    而且学习者查到 B 时看不到这组辨析——这是硬缺口；
 *  - `network.synonyms` 只是列了个近义词，没建档顶多少一条延伸阅读——软缺口。
 *
 * 所以 `contrast` 记 3 分、`network` 记 1 分。只按次数排会被 network 刷屏：
 * 一个常见词被十几个词列为同义词，但它未必需要单独一整个义项组。
 */
const SOURCE_WEIGHT = { contrast: 3, network: 1 };

/** 计算加权分 */
function scoreOf(sources) {
  let score = 0;
  for (const [k, n] of Object.entries(sources)) score += (SOURCE_WEIGHT[k] ?? 1) * n;
  return score;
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
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.count - a.count ||
        a.word.localeCompare(b.word),
    );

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
