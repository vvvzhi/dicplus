/**
 * 从 manifest + 各词表生成批次维度索引（docs/batch-table.md）。
 *
 * 新增一批原本要改三处：词表、manifest、README/docs 的批次目录。第三处纯属
 * 抄写，抄错也没人发现——batch49 的维度说明就在 README 里多出一个顿号。
 * 这里让维度表只有一个事实源：词表里的 words[].dimension，manifest 负责登记，
 * 本工具负责渲染。check-manifest 会保证两者一致。
 *
 * 用法：node tools/gen-batch-table.js [--check]
 */

import { promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { readFile, writeFile } = fs;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(ROOT, 'tools/manifest.json');
const TEMPLATE = join(ROOT, 'tools/batch-table.tpl.md');
const OUTPUT = join(ROOT, 'docs/batch-table.md');

const readJson = async (file) =>
  JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));

export function dimensionsOf(doc) {
  // 按词表内首次出现顺序，避免 Set 顺序受词序调整影响时产生无意义 diff。
  return [...new Set((doc?.words ?? []).map((w) => String(w?.dimension ?? '').trim()).filter(Boolean))];
}

export function renderTable(manifest, docs, template) {
  const rows = manifest.lists.map((item) => {
    const name = item.file.split(/[\\/]/).pop();
    const doc = docs.get(name);
    const dims = doc ? dimensionsOf(doc) : [];
    const label = item.id === 'sample50' ? '验收集' : `第 ${item.batch} 批`;
    const words = Number.isInteger(item.words) ? item.words : (doc?.words?.length ?? 0);
    return `| ${label} | \`${item.file}\` | ${words} | ${dims.join('、') || '—'} |`;
  });
  return template
    .replace('{{ROWS}}', rows.join('\n'))
    .replace('{{COUNT}}', String(manifest.lists.length))
    .replace('{{WORDS}}', String(manifest.lists.reduce((n, l) => n + Number(l.words || 0), 0)));
}

async function main() {
  const check = process.argv.includes('--check');
  const [manifest, template] = await Promise.all([readJson(MANIFEST), readFile(TEMPLATE, 'utf8')]);
  const docs = new Map();
  for (const item of manifest.lists) {
    const name = item.file.split(/[\\/]/).pop();
    docs.set(name, await readJson(join(ROOT, 'tools', name)));
  }
  const text = renderTable(manifest, docs, template);
  if (check) {
    const current = await readFile(OUTPUT, 'utf8');
    if (current !== text) {
      console.error('docs/batch-table.md 与词表不同步，请运行 node tools/gen-batch-table.js');
      return 1;
    }
    console.log('批次维度表与词表一致。');
    return 0;
  }
  await writeFile(OUTPUT, text, 'utf8');
  console.log(`已生成 ${OUTPUT}`);
  return 0;
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invokedDirectly) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error(`错误: ${e.message}`);
      process.exit(1);
    });
}
