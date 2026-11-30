/**
 * 语料层：统一读取词条 / 题库 / 状态 / 历史，并建立索引。
 *
 * 在这之前，`src/cli.js`、`src/deck.js`、`tools/sample.js` 各写了一遍
 * 「读目录 → 剥 BOM → JSON.parse → 按 headword 过滤」。三份实现的差异不出在
 * 正常路径上，而是出在出错路径上：一处包了文件名，一处只抛原错，一处直接把
 * 坏文件静默跳过。数据一多，排查一个 BOM 或一个拼写错误要翻三个文件。
 *
 * 这里只做读取、索引与统计，不做质量判定——判定在 validate / acceptance 层。
 *
 *   loadCorpus({ entriesDir, cardsDir })
 *     → { entries, cardSets, byHeadword, bySense, stats }
 *
 * `entries` 是数组（保持目录文件名排序，输出稳定可 diff），`byHeadword` 是
 * 小写词头 → 词条，`cardSets` 是词头原样 → 题库（沿用 deck.js 的约定）。
 */

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

/** 去掉 UTF-8 BOM（Windows 记事本 / PowerShell Out-File 默认会写） */
export const stripBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/**
 * 读一个 JSON 文件，出错时带上文件名。
 *
 * 目录里有几十个词条时，「Unexpected token }」这种报错无法定位问题，
 * 所以 JSON 语法错误必须包装。缺文件（ENOENT）按调用方要求处理：
 * 默认返回 null，方便「可选目录」这类场景。
 *
 * @param {string} file
 * @param {{missingOk?: boolean}} [opts]
 * @returns {Promise<any|null>}
 */
export async function readJsonFile(file, opts = {}) {
  const { missingOk = false } = opts;
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if (missingOk && e.code === 'ENOENT') return null;
    throw e;
  }
  try {
    return JSON.parse(stripBom(text));
  } catch (e) {
    throw new Error(`${file} 不是合法 JSON：${e.message}`);
  }
}

/**
 * 读目录下全部 .json，按文件名排序。
 *
 * 排序不是洁癖：校验输出、覆盖度报告、导出的 note 顺序都直接吃这个顺序，
 * 不排序会让同一份数据两次运行产生不同 diff。
 *
 * @param {string} dir
 * @param {{missingOk?: boolean}} [opts]
 * @returns {Promise<Array<{file: string, path: string, doc: any}>>}
 */
export async function readJsonDir(dir, opts = {}) {
  const { missingOk = true } = opts;
  let names;
  try {
    names = await readdir(dir);
  } catch (e) {
    if (missingOk && e.code === 'ENOENT') return [];
    throw e;
  }
  const out = [];
  for (const file of names.filter((n) => n.endsWith('.json')).sort()) {
    const path = join(dir, file);
    out.push({ file, path, doc: await readJsonFile(path) });
  }
  return out;
}

/** 词条判定：有 headword 与 senses 数组 */
export const isEntryDoc = (doc) => Boolean(doc) && typeof doc.headword === 'string' && Array.isArray(doc.senses);

/** 题库判定：有 headword 与 cards 数组（顺序重要：*.cards.json 里也可能有 senses 同名字段） */
export const isCardSetDoc = (doc) => Boolean(doc) && typeof doc.headword === 'string' && Array.isArray(doc.cards);

/**
 * 读词条。
 * @returns {Promise<{entries: object[], byHeadword: Map<string, object>, files: Map<string, string>}>}
 */
export async function loadEntriesWithIndex(dir) {
  const docs = await readJsonDir(dir);
  const entries = [];
  const byHeadword = new Map();
  const files = new Map();

  for (const { file, doc } of docs) {
    if (!isEntryDoc(doc)) continue;
    entries.push(doc);
    const key = doc.headword.trim().toLowerCase();
    byHeadword.set(key, doc);
    files.set(key, file);
  }
  return { entries, byHeadword, files };
}

/**
 * 读题库，按 headword 建索引。
 *
 * 只认真正带 cards 数组的文件：同目录下可能同时放着 *.entry.json，
 * 若只按 headword 判断，词条会静默覆盖掉同名词库。
 */
export async function loadCardSetsWithIndex(dir) {
  const docs = await readJsonDir(dir);
  const cardSets = new Map();
  const files = new Map();
  for (const { file, doc } of docs) {
    if (!isCardSetDoc(doc)) continue;
    cardSets.set(doc.headword, doc);
    files.set(doc.headword, file);
  }
  return { cardSets, files };
}

/**
 * 一次读齐词条与题库，并建立常用索引。
 *
 * @param {{entriesDir?: string, cardsDir?: string}} [opts]
 */
export async function loadCorpus(opts = {}) {
  const { entriesDir = 'data/entries', cardsDir = 'data/cardsets' } = opts;

  const entryPart = await loadEntriesWithIndex(entriesDir);
  const cardPart = await loadCardSetsWithIndex(cardsDir);

  // 词头 → 题库：用词条的实际写法查，避免大小写差异导致「有词条没题库」的假象
  const cardSetsByEntryHeadword = new Map();
  const cardSetsLower = new Map();
  for (const [headword, set] of cardPart.cardSets) {
    cardSetsByEntryHeadword.set(headword, set);
    cardSetsLower.set(headword.trim().toLowerCase(), set);
  }

  const bySense = new Map();
  for (const entry of entryPart.entries) {
    const set = cardSetsByEntryHeadword.get(entry.headword) ?? cardSetsLower.get(entry.headword.trim().toLowerCase());
    for (const sense of entry.senses ?? []) {
      if (typeof sense?.id !== 'string') continue;
      bySense.set(`${entry.headword}::${sense.id}`, { entry, sense, set });
    }
  }

  const stats = {
    entries: entryPart.entries.length,
    senses: [...bySense.keys()].length,
    cardSets: cardPart.cardSets.size,
    cards: [...cardPart.cardSets.values()].reduce((n, s) => n + (Array.isArray(s.cards) ? s.cards.length : 0), 0),
    entriesWithoutCards: entryPart.entries
      .filter((e) => !(cardSetsByEntryHeadword.has(e.headword) || cardSetsLower.has(e.headword.trim().toLowerCase())))
      .map((e) => e.headword),
    cardSetsWithoutEntry: [...cardPart.cardSets.keys()].filter(
      (h) => !entryPart.byHeadword.has(h.trim().toLowerCase()),
    ),
  };

  return {
    entries: entryPart.entries,
    cardSets: cardPart.cardSets,
    byHeadword: entryPart.byHeadword,
    entryFiles: entryPart.files,
    cardFiles: cardPart.files,
    bySense,
    stats,
  };
}

/**
 * 取某个词条的题库（大小写不敏感）。
 * @param {ReturnType<typeof loadCorpus>} corpus
 * @param {string} headword
 */
export function cardSetOf(corpus, headword) {
  const h = String(headword ?? '').trim();
  if (corpus.cardSets.has(h)) return corpus.cardSets.get(h);
  const lower = h.toLowerCase();
  for (const [k, v] of corpus.cardSets) if (k.trim().toLowerCase() === lower) return v;
  return null;
}
