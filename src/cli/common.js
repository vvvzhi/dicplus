/**
 * 命令之间共用的 JSON 读取与校验结果打印。
 *
 * 手工编辑过的词条常带 BOM（Windows 记事本 / PowerShell 默认行为），
 * 直接 JSON.parse 会报「Unexpected token」，看着像内容坏了。统一在这里剥掉。
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { C } from './output.js';

export async function loadJson(file) {
  const text = (await readFile(resolve(file), 'utf8')).replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} 不是合法 JSON：${e.message}`);
  }
}

export function printResult(file, result) {
  const name = result.headword ?? file;
  if (result.ok) {
    console.log(`${C.green('✔')} ${C.bold(name)} ${C.dim(`(${file})`)} — ${result.warnings.length} 条提示`);
  } else {
    console.log(`${C.red('✘')} ${C.bold(name)} ${C.dim(`(${file})`)} — ${result.errors.length} 个错误`);
  }
  for (const e of result.errors) console.log(`   ${C.red('error')} ${C.dim(e.path)} ${e.msg ?? e.message}`);
  for (const w of result.warnings) console.log(`   ${C.yellow('warn ')} ${C.dim(w.path)} ${w.msg ?? w.message}`);
}

/** 题库文件（*.cards.json）与词条文件走不同规则 */
export const isCardsFile = (file, doc) =>
  /\.cards\.json$/i.test(file) || (Array.isArray(doc?.cards) && !Array.isArray(doc?.senses));

/** 从文件名取词头：`bargain.cards.json` / `bargain.entry.json` / `bargain.json` */
export function fileHeadword(file) {
  return file.split(/[\\/]/).pop().replace(/\.(entry|cards)?\.?json$/i, '') || null;
}

/**
 * 展开参数里的目录：`validate` 收目录，用户自然会拿目录来 validate。
 * 目录内按文件名排序，保证输出稳定、可 diff。
 */
export async function expandTargets(targets) {
  const out = [];
  for (const t of targets) {
    const abs = resolve(t);
    let info;
    try {
      info = await stat(abs);
    } catch {
      throw new Error(`找不到 ${t}`);
    }
    if (!info.isDirectory()) {
      out.push({ file: t, doc: await loadJson(t) });
      continue;
    }
    const names = (await readdir(abs)).filter((n) => n.endsWith('.json')).sort();
    for (const n of names) out.push({ file: join(t, n), doc: await loadJson(join(t, n)) });
  }
  return out;
}
