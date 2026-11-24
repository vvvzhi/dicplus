/**
 * 卡组存储：词条 / 题库 / 复习状态三层分开。
 *
 *   data/entries/<headword>.entry.json   词条（内容）
 *   data/cardsets/<headword>.cards.json  题库（题目卡）
 *   data/state/<key>.json                复习状态（一张题目卡一条）
 *
 * 状态必须按「单张题目卡」记录，不能按词条：同一个词有 recall /
 * collocation / production 三张卡，遗忘曲线各不相同。
 */

import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join, basename } from 'node:path';

/** 状态键：词头 + 义项 + 题型 */
export function cardKey(headword, senseId, type) {
  return `${headword}::${senseId}::${type}`;
}

/** 状态键 → 文件名（避开 Windows 非法字符，并保持可读） */
export function keyToFilename(key) {
  return `${key.replace(/::/g, '__').replace(/[\\/:*?"<>|]/g, '_')}.json`;
}

async function readJsonDir(dir) {
  let files;
  try {
    files = await readdir(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  const out = [];
  for (const f of files.filter((n) => n.endsWith('.json'))) {
    out.push(JSON.parse(await readFile(join(dir, f), 'utf8')));
  }
  return out;
}

export async function loadEntries(dir) {
  const docs = await readJsonDir(dir);
  return docs.filter((d) => d && typeof d.headword === 'string' && Array.isArray(d.senses));
}

export async function loadCardSets(dir) {
  const docs = await readJsonDir(dir);
  const map = new Map();
  for (const d of docs) {
    // 只认真正带 cards 数组的文件：同目录下可能同时放着 *.entry.json，
    // 若只按 headword 判断，词条会静默覆盖掉同名词库。
    if (d?.headword && Array.isArray(d.cards)) map.set(d.headword, d);
  }
  return map;
}

/**
 * 读取复习状态。
 * 兼容旧格式 `{ headword, card }`（按词条存）：会展开成多张卡的状态。
 * @returns {Promise<Map<string, object>>} key → srs card
 */
export async function loadState(dir) {
  const docs = await readJsonDir(dir);
  const map = new Map();
  for (const d of docs) {
    if (d?.key && d.card) {
      map.set(d.key, d.card);
    } else if (d?.headword && d.card) {
      // 旧格式：一个词条一条状态，退化为按词头占位
      map.set(d.headword, d.card);
    }
  }
  return map;
}

export async function saveState(dir, key, card, meta = {}) {
  await mkdir(dir, { recursive: true });
  const file = join(dir, keyToFilename(key));
  await writeFile(file, JSON.stringify({ key, ...meta, card }, null, 2), 'utf8');
  return file;
}

/** 组合成 buildQueue / session 需要的条目 */
export function joinDeck(entries, cardSets, state) {
  const items = [];
  for (const entry of entries) {
    const set = cardSets.get(entry.headword);
    if (!set) continue;
    const cards = Array.isArray(set) ? set : (set.cards ?? []);
    const defaultSense = set.sense_id ?? entry.senses?.[0]?.id ?? 's1';

    for (const questionCard of cards) {
      const senseId = questionCard.sense_id ?? defaultSense;
      const type = questionCard.type ?? 'recall';
      const key = cardKey(entry.headword, senseId, type);
      items.push({
        entry,
        questionCard,
        key,
        card: state.get(key) ?? null,
        // 未标注时按默认义项填充，便于渲染
        sense_id: senseId,
        type,
      });
    }
  }
  return items;
}

export { basename };
