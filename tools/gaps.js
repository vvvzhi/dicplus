/**
 * 缺口报告 CLI。
 *
 *   node tools/gaps.js                      # 人读：缺档词 + 孤立词条 + 辨析不对称
 *   node tools/gaps.js --top 20             # 多看几个
 *   node tools/gaps.js --json               # 机器可读
 *   node tools/gaps.js --suggest 9          # 直接给下一批候选
 *   node tools/gaps.js --write-batch 50     # 生成 tools/batch50.json 骨架（不覆盖已有文件）
 *
 * 选词口径固定（见 src/core/gaps.js）：按「被引用却查不到」的次数排序，
 * 不再每次临时改脚本、改口径。
 */

import { writeFile, access } from 'node:fs/promises';
import { loadCorpus } from '../src/core/corpus.js';
import { scanGaps, suggestNext } from '../src/core/gaps.js';

const C = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

const displayWidth = (s) =>
  [...String(s)].reduce(
    (w, ch) => w + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1),
    0,
  );
const padEndW = (s, width) => String(s) + ' '.repeat(Math.max(0, width - displayWidth(s)));

function parseArgs(argv) {
  const flags = new Map();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--entries' || a === '--cards' || a === '--top' || a === '--suggest' || a === '--write-batch') {
      flags.set(a, argv[++i]);
    } else if (a.startsWith('-')) {
      flags.set(a, true);
    }
  }
  return {
    entriesDir: flags.get('--entries') ?? 'data/entries',
    cardsDir: flags.get('--cards') ?? 'data/cardsets',
    top: Math.max(1, Number(flags.get('--top') ?? 20)),
    suggest: flags.has('--suggest') ? Math.max(1, Number(flags.get('--suggest'))) : 0,
    writeBatch: flags.has('--write-batch') ? String(flags.get('--write-batch')) : null,
    json: flags.get('--json') === true,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const corpus = await loadCorpus({ entriesDir: args.entriesDir, cardsDir: args.cardsDir });
  const gaps = scanGaps(corpus);
  const next = suggestNext(gaps, args.suggest || 9);

  if (args.json) {
    console.log(JSON.stringify({ ...gaps, suggest: next }, null, 2));
    return 0;
  }

  console.log(C.bold('\n词库缺口'));
  console.log(
    C.dim(
      `  ${gaps.totalEntries} 个词条 · ${corpus.stats.senses} 个义项 · ${corpus.stats.cards} 张卡` +
        ` · 被引用 ${gaps.totalReferences} 次 · 需补 ${gaps.missing.length} 个词`,
    ),
  );

  if (gaps.missing.length === 0) {
    console.log(C.green('\n✔ 所有被引用的词都已建档。\n'));
  } else {
    console.log(C.bold(`\n被引用却查不到（前 ${Math.min(args.top, gaps.missing.length)}）`));
    console.log(C.dim(`${padEndW('词', 18)}${padEndW('次数', 7)}${padEndW('来源', 22)}引用者`));
    for (const g of gaps.missing.slice(0, args.top)) {
      const src = Object.entries(g.sources)
        .map(([k, v]) => `${k}×${v}`)
        .join(' ');
      const from = g.from.slice(0, 4).join('、') + (g.from.length > 4 ? ` 等${g.from.length}词` : '');
      console.log(`${padEndW(g.word, 18)}${padEndW(String(g.count), 7)}${padEndW(src, 22)}${C.dim(from)}`);
    }
    if (gaps.missing.length > args.top) {
      console.log(C.dim(`  ……另有 ${gaps.missing.length - args.top} 个，加 --top 显示更多。`));
    }
  }

  if (args.suggest) {
    console.log(C.bold(`\n下一批候选（${next.length} 个，按引用次数）`));
    for (const g of next) {
      console.log(`  ${C.cyan(g.word.padEnd(16))}${C.dim(g.hint)}`);
    }
  }

  if (gaps.orphanEntries.length) {
    console.log(C.bold('\n有词条没题库') + C.dim(`（${gaps.orphanEntries.length}）`));
    for (const h of gaps.orphanEntries) console.log(`  ${C.yellow(h)}`);
  }
  if (gaps.orphanCardSets.length) {
    console.log(C.bold('\n有题库没词条') + C.dim(`（${gaps.orphanCardSets.length}）`));
    for (const h of gaps.orphanCardSets) console.log(`  ${C.yellow(h)}`);
  }
  if (gaps.contrastAsymmetry.length) {
    console.log(C.bold('\n辨析不对称') + C.dim(`（${gaps.contrastAsymmetry.length}）`));
    for (const w of gaps.contrastAsymmetry.slice(0, 10)) console.log(`  ${C.yellow(w.path)} ${C.dim(w.msg)}`);
  }

  if (args.writeBatch) {
    const n = Number(args.writeBatch);
    if (!Number.isInteger(n) || n < 2) {
      console.error(C.red('--write-batch 需要一个 ≥2 的批次号'));
      return 1;
    }
    const file = `tools/batch${n}.json`;
    try {
      await access(file);
      console.error(C.red(`${file} 已存在，不覆盖。请先确认这一批是否已经写过。`));
      return 1;
    } catch {
      // 不存在才写
    }
    const words = suggestNext(gaps, 9).map((g) => ({
      word: g.word,
      dimension: '待定',
      note: `${g.hint}——请改写为具体的辨析要点`,
    }));
    const doc = {
      description: `第${n}批（骨架，由 tools/gaps.js 生成）。词按「被引用却查不到」的次数排序；dimension 与 note 需要人工改成成体系的三个维度。`,
      version: '1.0.0',
      words,
    };
    await writeFile(file, JSON.stringify(doc, null, 2) + '\n', 'utf8');
    console.log(`\n${C.green('✔')} 已写出 ${file}（${words.length} 词骨架）。`);
    console.log(C.dim('  下一步：改成三个维度、补 note、把这一批加进 tools/manifest.json，再逐词写词条。'));
  }

  console.log('');
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error(C.red(`错误: ${e.message}`));
    process.exit(1);
  });
