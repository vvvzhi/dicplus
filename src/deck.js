/**
 * 卡组加载：把词条 + 卡片 + 复习状态组合成队列输入。
 * 存储约定（可选，纯本地 JSON）：
 *   data/entries/<headword>.json   词条
 *   data/cards/<headword>.json     { headword, card: {...} }
 */

import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join, basename } from 'node:path';

export async function loadEntries(dir) {
  let files;
  try {
    files = await readdir(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  const entries = [];
  for (const f of files.filter((n) => n.endsWith('.json'))) {
    entries.push(JSON.parse(await readFile(join(dir, f), 'utf8')));
  }
  return entries;
}

export async function loadCards(dir) {
  const map = new Map();
  let files;
  try {
    files = await readdir(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return map;
    throw e;
  }
  for (const f of files.filter((n) => n.endsWith('.json'))) {
    const rec = JSON.parse(await readFile(join(dir, f), 'utf8'));
    if (rec?.headword) map.set(rec.headword, rec.card);
  }
  return map;
}

export async function saveCard(dir, headword, card) {
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${basename(headword)}.json`);
  await writeFile(file, JSON.stringify({ headword, card }, null, 2), 'utf8');
  return file;
}

/** 组合为 buildQueue 需要的 [{entry, card}] */
export function joinDeck(entries, cardMap) {
  return entries.map((entry) => ({ entry, card: cardMap.get(entry.headword) ?? null }));
}
