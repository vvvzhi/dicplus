/**
 * 卡组存储：词条 / 题库 / 复习状态 / 复习历史四层分开。
 *
 *   data/entries/<headword>.entry.json   词条（内容）
 *   data/cardsets/<headword>.cards.json  题库（题目卡）
 *   data/state/<key>.json                复习状态（一张题目卡一条，只存最新）
 *   data/history/<key>.jsonl             复习历史（每次作答一行，只追加）
 *
 * 状态必须按「单张题目卡」记录，不能按词条：同一个词有 recall /
 * collocation / production 三张卡，遗忘曲线各不相同。
 *
 * 历史单独一个文件而不是塞进状态里：
 *  - 状态要频繁重写，历史只追加，混在一起会让每次作答都重写一遍全部历史；
 *  - 历史是「已发生的事实」，不该因为状态被修正而丢失；
 *  - 导出 Anki 的 revlog 需要逐条记录，只读状态还原不出来。
 */

import { readFile, readdir, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { join, basename } from 'node:path';

/** 状态键：词头 + 义项 + 题型 */
export function cardKey(headword, senseId, type) {
  return `${headword}::${senseId}::${type}`;
}

/** 状态键 → 文件名（避开 Windows 非法字符，并保持可读） */
export function keyToFilename(key) {
  return `${key.replace(/::/g, '__').replace(/[\\/:*?"<>|]/g, '_')}.json`;
}

/**
 * 去掉 UTF-8 BOM。
 *
 * Windows 上 PowerShell 的 `Out-File -Encoding utf8`、记事本「UTF-8 带 BOM」
 * 都会在文件开头写 EF BB BF，而 JSON.parse 不认它，报的错是
 * `Unexpected token '\uFEFF'` —— 看起来像内容坏了，其实是编码头。
 * 词条与状态文件都可能被人手工编辑，所以读取时统一剥掉。
 */
const stripBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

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
    const text = stripBom(await readFile(join(dir, f), 'utf8'));
    try {
      out.push(JSON.parse(text));
    } catch (e) {
      // 带上文件名：目录里有几十个文件时，光报 JSON 语法错没法定位
      throw new Error(`${join(dir, f)} 不是合法 JSON：${e.message}`);
    }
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

/** 历史文件名：与状态同键，扩展名换成 .jsonl */
export function keyToHistoryFilename(key) {
  return keyToFilename(key).replace(/\.json$/, '.jsonl');
}

/**
 * 追加一条复习历史。一行一条 JSON，追加写，永不重写。
 *
 * 为什么用 JSONL 而不是一个大 JSON 数组：追加时不必读出全部历史再写回，
 * 会话中途崩溃也不会把已有记录写坏——最多丢最后一行不完整的。
 */
export async function appendHistory(dir, key, record) {
  await mkdir(dir, { recursive: true });
  const file = join(dir, keyToHistoryFilename(key));
  await appendFile(file, `${JSON.stringify({ key, ...record })}\n`, 'utf8');
  return file;
}

/**
 * 读取复习历史。
 * @param {string} dir
 * @returns {Promise<Map<string, object[]>>} key → 按时间升序的记录
 */
export async function loadHistory(dir) {
  let files;
  try {
    files = await readdir(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return new Map();
    throw e;
  }

  const map = new Map();
  for (const f of files.filter((n) => n.endsWith('.jsonl')).sort()) {
    const text = stripBom(await readFile(join(dir, f), 'utf8'));
    // 最后一行可能因为中断而残缺：跳过解析失败的，而不是整份丢掉
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let rec;
      try {
        rec = JSON.parse(line);
      } catch {
        continue;
      }
      if (!rec?.key) continue;
      if (!map.has(rec.key)) map.set(rec.key, []);
      map.get(rec.key).push(rec);
    }
  }
  // 同一毫秒内的多次作答顺序不保证，按 at 稳定排序
  for (const list of map.values()) {
    list.sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')));
  }
  return map;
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
