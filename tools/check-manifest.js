/**
 * 批次清单一致性检查。
 *
 * `tools/manifest.json` 是批次注册中心：sample-all 与 CI 都只认它。
 * 清单一旦和磁盘上的词表脱节，覆盖率门槛就会静默失效——比如新加了一份
 * `tools/batch50.json` 却忘了登记，全量抽检根本不会跑它，CI 照样全绿。
 *
 * 检查项：
 *  1. 清单里每份词表都存在，且 id 与文件名一致；
 *  2. `tools/` 下每份带 words 的词表都在清单里（没有漏登记）；
 *  3. 每份词表的词数、维度列表与清单记录一致（记录不能过期）；
 *  4. 批次号连续无空洞、无重复，currentBatch 等于最大批次；
 *  5. 全部词表之间没有重复词（同一个词属于两批，会重复出卡）。
 *
 * 用法：
 *   node tools/check-manifest.js
 *   node tools/check-manifest.js --json
 */

import { readFile, readdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { C as sharedC } from '../src/terminal.js';
import { fileURLToPath } from 'node:url';

const C = sharedC;

const readJson = async (file) => {
  const text = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} 不是合法 JSON：${e.message}`);
  }
};

/**
 * 纯函数：给定清单与磁盘上的词表内容，返回问题列表。
 * 独立出来是为了能在测试里直接构造坏数据。
 *
 * @param {object} manifest
 * @param {Map<string, object>} docs  文件名（不含目录）→ 词表内容
 * @returns {Array<{kind: string, msg: string}>}
 */
export function checkManifest(manifest, docs) {
  const problems = [];

  if (!Array.isArray(manifest?.lists) || manifest.lists.length === 0) {
    return [{ kind: 'manifest', msg: '清单里没有 lists 数组或为空' }];
  }

  const seenIds = new Set();
  const seenBatches = new Map();
  const registeredFiles = new Set();
  const wordOwner = new Map();

  for (const item of manifest.lists) {
    const id = String(item?.id ?? '');
    const file = String(item?.file ?? '');
    const name = basename(file);

    if (!id) problems.push({ kind: 'manifest', msg: `有条目缺少 id（file=${file || '?'}）` });
    if (!file) {
      problems.push({ kind: 'manifest', msg: `条目 ${id || '?'} 缺少 file` });
      continue;
    }

    if (seenIds.has(id)) problems.push({ kind: 'duplicate-id', msg: `清单里 id 重复：${id}` });
    seenIds.add(id);

    if (registeredFiles.has(name)) {
      problems.push({ kind: 'duplicate-file', msg: `清单里 file 重复：${file}` });
    }
    registeredFiles.add(name);

    if (!Number.isInteger(item?.batch) || item.batch < 1) {
      problems.push({ kind: 'batch', msg: `条目 ${id} 的 batch 不是正整数：${item?.batch}` });
    } else {
      if (seenBatches.has(item.batch)) {
        problems.push({
          kind: 'batch',
          msg: `批次号 ${item.batch} 重复：${seenBatches.get(item.batch)} 与 ${id}`,
        });
      }
      seenBatches.set(item.batch, id);
    }

    // id 与文件名一致：batch7 ↔ tools/batch7.json
    const expected = id === 'sample50' ? 'sample50.json' : `${id}.json`;
    if (name !== expected) {
      problems.push({ kind: 'id-file', msg: `条目 ${id} 的 file 是 ${name}，按 id 应为 ${expected}` });
    }

    const doc = docs.get(name);
    if (!doc) {
      problems.push({ kind: 'missing-file', msg: `清单登记了 ${file}，但 tools/ 下没有这个文件` });
      continue;
    }
    if (!Array.isArray(doc.words) || doc.words.length === 0) {
      problems.push({ kind: 'bad-list', msg: `${name} 里没有 words 数组` });
      continue;
    }

    if (Number.isInteger(item.words) && item.words !== doc.words.length) {
      problems.push({
        kind: 'stale-count',
        msg: `${id} 清单记 ${item.words} 词，实际 ${doc.words.length} 词（词表改过但清单没更新）`,
      });
    }

    // 维度列表登记在 manifest：README/docs 的批次表从它生成，
    // 词表改了 dimension 却没同步登记时，文档会静默过期。
    const actualDims = [...new Set(doc.words.map((w) => String(w?.dimension ?? '').trim()).filter(Boolean))];
    if (Array.isArray(item.dimensions)) {
      const listed = item.dimensions.map((d) => String(d).trim());
      if (listed.length !== actualDims.length || listed.some((d, i) => d !== actualDims[i])) {
        problems.push({
          kind: 'stale-dimensions',
          msg: `${id} 清单记维度 [${listed.join('、')}]，实际 [${actualDims.join('、')}]（词表改过但清单没更新）`,
        });
      }
    } else {
      problems.push({ kind: 'missing-dimensions', msg: `${id} 缺 dimensions 登记` });
    }

    for (const w of doc.words) {
      const word = String(w?.word ?? '').trim().toLowerCase();
      if (!word) {
        problems.push({ kind: 'bad-word', msg: `${name} 里有空词条` });
        continue;
      }
      if (!String(w?.dimension ?? '').trim()) {
        problems.push({ kind: 'bad-word', msg: `${name} 的「${word}」缺 dimension` });
      }
      if (!String(w?.note ?? '').trim()) {
        problems.push({ kind: 'bad-word', msg: `${name} 的「${word}」缺 note（考察说明）` });
      }
      if (wordOwner.has(word)) {
        problems.push({
          kind: 'duplicate-word',
          msg: `「${word}」同时出现在 ${wordOwner.get(word)} 与 ${name}，会重复出卡`,
        });
      } else {
        wordOwner.set(word, name);
      }
    }
  }

  // 磁盘上有、清单里没有 → 漏登记
  for (const [name, doc] of docs) {
    if (!Array.isArray(doc?.words)) continue;
    if (!registeredFiles.has(name)) {
      problems.push({
        kind: 'unregistered',
        msg: `tools/${name} 是词表但没在 manifest.json 登记，全量抽检不会跑它`,
      });
    }
  }

  // 批次连续性：1（验收集）之后应为 2,3,4… 无空洞
  const batches = [...seenBatches.keys()].sort((a, b) => a - b);
  for (let i = 1; i < batches.length; i++) {
    if (batches[i] !== batches[i - 1] + 1) {
      problems.push({
        kind: 'gap',
        msg: `批次号不连续：${batches[i - 1]} 之后直接是 ${batches[i]}`,
      });
    }
  }
  if (batches.length > 0 && batches[0] !== 1) {
    problems.push({ kind: 'gap', msg: `最小批次号应为 1（验收集），实际 ${batches[0]}` });
  }

  const maxBatch = batches.at(-1) ?? 0;
  if (manifest.currentBatch !== maxBatch) {
    problems.push({
      kind: 'current-batch',
      msg: `currentBatch=${manifest.currentBatch}，但清单里最大批次是 ${maxBatch}`,
    });
  }

  return problems;
}

async function main() {
  const json = process.argv.includes('--json');
  const manifest = await readJson('tools/manifest.json');

  const names = (await readdir('tools')).filter((f) => f.endsWith('.json') && f !== 'manifest.json');
  const docs = new Map();
  for (const name of names) docs.set(name, await readJson(join('tools', name)));

  const problems = checkManifest(manifest, docs);

  if (json) {
    console.log(JSON.stringify({ ok: problems.length === 0, lists: manifest.lists.length, problems }, null, 2));
    return problems.length === 0 ? 0 : 1;
  }

  const totalWords = [...docs.values()]
    .filter((d) => Array.isArray(d?.words))
    .reduce((n, d) => n + d.words.length, 0);

  console.log(C.bold(`\n批次清单（manifest.json）`));
  console.log(
    C.dim(
      `  ${manifest.lists.length} 份词表 · 当前批次 ${manifest.currentBatch} · 词表内共 ${totalWords} 个词` +
        ` · tools/ 下 ${names.length} 个 json`,
    ),
  );

  if (problems.length === 0) {
    console.log(C.green('\n✔ 清单与磁盘一致，批次连续，无重复词。\n'));
    return 0;
  }

  console.log(C.red(`\n✘ ${problems.length} 个问题：`));
  for (const p of problems) console.log(`  ${C.yellow(p.kind.padEnd(14))}${p.msg}`);
  console.log('');
  return 1;
}

const invokedDirectly =
  process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (invokedDirectly) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error(C.red(`错误: ${e.message}`));
      process.exit(1);
    });
}
