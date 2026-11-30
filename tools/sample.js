/**
 * 单份词表抽检（docs/acceptance.md 的执行器）
 *
 * 两类输出，用途完全不同：
 *  1. **覆盖率**：哪些维度还是空白、下一个该写哪个词。库很小时这个最重要。
 *  2. **否决项**：已写词条里有没有命中一票否决 / 结构性缺陷。有就退出码 1。
 *
 * 用法：
 *   node tools/sample.js                        # 默认读 data/entries
 *   node tools/sample.js --entries 目录
 *   node tools/sample.js --json                 # 机器可读，供 CI
 *   node tools/sample.js --min-coverage 50      # 覆盖率低于阈值则以 1 退出
 *   node tools/sample.js --list tools/batch2.json   # 换一份词表（扩展集）
 *
 * 为什么要有 --list：验收集（sample50）写满之后，`--min-coverage 100` 就永远通过，
 * 门槛从此不会再失败——一个不会失败的检查等于没有检查。扩词时新增一份词表、
 * 各自卡 100%，门槛才继续有效；每一批都是「先列词，再逐词写完才允许合入」。
 *
 * 判定逻辑（evaluateList / vetoes / checklist）是导出的纯函数：
 * `tools/sample-all.js` 一次读入全库词条后逐份词表复用同一套规则，
 * 不允许第二个实现——规则漂移比漏检更难发现。
 */

import { join, dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEntry, detectCircular } from '../src/validate.js';
import { vetoes, checklist, accept } from '../src/core/acceptance.js';
import { readJsonDir, readJsonFile } from '../src/core/corpus.js';

const HERE = dirname(fileURLToPath(import.meta.url));

const C = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

const displayWidth = (s) =>
  [...String(s)].reduce(
    (w, ch) => w + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1),
    0,
  );
const padEndW = (s, width) => String(s) + ' '.repeat(Math.max(0, width - displayWidth(s)));

// ---------------------------------------------------------------- 参数

export function parseArgs(argv) {
  const flags = new Map();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--entries' || a === '--min-coverage' || a === '--list') flags.set(a, argv[++i]);
    else if (a.startsWith('-')) flags.set(a, true);
  }
  return {
    entriesDir: flags.get('--entries') ?? 'data/entries',
    list: flags.get('--list') ?? null,
    json: flags.get('--json') === true,
    minCoverage: flags.has('--min-coverage') ? Number(flags.get('--min-coverage')) : null,
  };
}

// ---------------------------------------------------------------- 读取

/**
 * 读一份词表。`list` 可以是相对 cwd 的路径，也可以是裸文件名（按 tools/ 找）。
 * @returns {Promise<{words: object[], path: string}>}
 */
export async function loadWordList(list) {
  const file = list ?? join(HERE, 'sample50.json');
  // 先按 cwd 解析，找不到再按 tools/ 找（裸文件名 `batch2.json` 的用法）
  let doc = await readJsonFile(file, { missingOk: true });
  let path = file;
  if (doc === null) {
    path = join(HERE, file);
    doc = await readJsonFile(path);
  }
  if (!Array.isArray(doc?.words) || doc.words.length === 0) {
    throw new Error(`${path} 里没有 words 数组`);
  }
  return { ...doc, path };
}

/** 读目录下全部词条；不存在时返回空数组（首次使用/空目录不该崩）。 */
export async function loadEntryDocs(dir) {
  const docs = await readJsonDir(dir);
  return docs.filter(({ doc }) => doc && typeof doc.headword === 'string' && Array.isArray(doc.senses))
    .map(({ file, doc }) => ({ file, doc }));
}

// ---------------------------------------------------------------- 判定

// 一票否决与体检指标定义在 src/core/acceptance.js：
// 这是「验收」而非「入库」规则，工具只是调用方。这里重新导出，
// 保持 tools/sample.js 的旧 import 路径可用（tests/sample.test.js 等）。
export { vetoes, checklist };

/**
 * 评估一份词表。
 *
 * @param {object} opts
 * @param {{words: object[], path: string}} opts.list  词表
 * @param {Array<{file: string, doc: object}>} opts.entries  全库词条（一次读入，多份词表复用）
 * @returns {{
 *   total: number, list: string, written: number, coverage: number,
 *   byDimension: Record<string, {total: number, done: number, missing: string[]}>,
 *   veto: number, errors: number,
 *   details: Array<{word: string, veto: object[], errors: number, warnings: number,
 *                   l1Blocks: number, l1Over: boolean, seedDrift: boolean,
 *                   missingL1Interference: boolean}>,
 *   next: string[],
 *   rows: Array<object>,
 * }}
 */
export function evaluateList({ list, entries }) {
  const byHeadword = new Map(entries.map((e) => [e.doc.headword.trim().toLowerCase(), e]));

  const rows = list.words.map((w) => {
    const hit = byHeadword.get(String(w.word).toLowerCase());
    return { ...w, done: Boolean(hit), file: hit?.file ?? null };
  });

  const written = rows.filter((r) => r.done);
  const details = written.map((r) => {
    const entry = byHeadword.get(String(r.word).toLowerCase()).doc;
    return { word: r.word, ...accept(entry) };
  });

  const byDimension = {};
  for (const r of rows) {
    byDimension[r.dimension] ??= { total: 0, done: 0, missing: [] };
    byDimension[r.dimension].total++;
    if (r.done) byDimension[r.dimension].done++;
    else byDimension[r.dimension].missing.push(r.word);
  }

  return {
    total: rows.length,
    list: basename(list.path),
    written: written.length,
    coverage: rows.length === 0 ? 0 : Number(((written.length / rows.length) * 100).toFixed(1)),
    byDimension,
    veto: details.reduce((n, d) => n + d.veto.length, 0),
    errors: details.reduce((n, d) => n + d.errors, 0),
    details: details.map(({ word, ...rest }) => ({ word, ...rest })),
    next: rows.filter((r) => !r.done).slice(0, 10).map((r) => r.word),
    rows,
  };
}

/** 报告是否通过：否决、错误、覆盖率门槛任一不满足即失败。 */
export function reportPassed(report, minCoverage = null) {
  if (report.veto > 0 || report.errors > 0) return false;
  if (minCoverage !== null && report.coverage < minCoverage) return false;
  return true;
}

// ---------------------------------------------------------------- 输出

function reportCoverage(rows) {
  const byDim = new Map();
  for (const r of rows) {
    const d = byDim.get(r.dimension) ?? { total: 0, done: 0, missing: [] };
    d.total++;
    if (r.done) d.done++;
    else d.missing.push(r.word);
    byDim.set(r.dimension, d);
  }

  console.log(C.bold('\n维度覆盖'));
  console.log(C.dim(`${padEndW('维度', 16)}${padEndW('已写/总数', 12)}进度`));
  for (const [dim, d] of byDim) {
    const bar = d.done === d.total ? C.green('满') : d.done === 0 ? C.dim('空') : `${d.done}/${d.total}`;
    console.log(
      padEndW(dim, 16) +
        padEndW(`${d.done}/${d.total}`, 12) +
        (d.done === 0 ? C.dim('（整块空白）') : bar),
    );
  }
  return byDim;
}

function reportSuggestions(rows, limit = 10) {
  const next = rows.filter((r) => !r.done).slice(0, limit);
  if (next.length === 0) {
    console.log(C.green(`\n词表里的 ${rows.length} 个词全部已写。`));
    return;
  }
  console.log(C.bold(`\n建议接下来写（按抽检表顺序取前 ${next.length} 个）`));
  for (const r of next) {
    console.log(`  ${C.dim(r.dimension.padEnd(14))}${r.word.padEnd(16)}${C.dim(r.note)}`);
  }
}

function reportChecks(details) {
  if (details.length === 0) return { veto: 0, errors: 0 };

  console.log(C.bold('\n已写词条体检'));
  let vetoCount = 0;
  let errorCount = 0;

  for (const d of details) {
    const mark = d.veto.length > 0 ? C.red('✘ 否决') : d.errors > 0 ? C.red('✘ 错误') : C.green('✔');
    console.log(`${mark} ${C.bold(d.word)}${d.warnings ? C.dim(`  ${d.warnings} 条提示`) : ''}`);

    for (const v of d.veto) {
      vetoCount++;
      console.log(`   ${C.red('一票否决')} ${C.dim(v.kind)} ${v.detail}`);
    }
    if (d.errors > 0) errorCount += d.errors;

    if (d.l1Over) console.log(`   ${C.yellow('warn')} L1 首屏 ${d.l1Blocks} 块（应 ≤7）`);
    if (d.seedDrift) console.log(`   ${C.yellow('warn')} srs_seed 与 difficulty 偏离较大`);
    if (d.missingL1Interference) console.log(`   ${C.yellow('warn')} 缺中文负迁移（本词典核心价值）`);
  }

  return { veto: vetoCount, errors: errorCount };
}

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sample = await loadWordList(args.list);
  const entries = await loadEntryDocs(args.entriesDir);
  const report = evaluateList({ list: sample, entries });

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          total: report.total,
          list: report.list,
          written: report.written,
          coverage: report.coverage,
          byDimension: report.byDimension,
          veto: report.veto,
          errors: report.errors,
          details: report.details,
          next: report.next,
        },
        null,
        2,
      ),
    );
    return reportPassed(report, args.minCoverage) ? 0 : 1;
  }

  console.log(C.bold(`\n${report.list} 抽检`));
  console.log(
    `  已写 ${C.bold(String(report.written))} / ${report.total}` +
      `　覆盖率 ${report.coverage >= 100 ? C.green(`${report.coverage.toFixed(0)}%`) : `${report.coverage.toFixed(0)}%`}`,
  );

  reportCoverage(report.rows);
  reportSuggestions(report.rows);

  const details = report.details;
  const checks = details.length === 0 ? { veto: 0, errors: 0 } : reportChecks(details);
  if (details.length === 0) {
    console.log(C.dim('\n目录里还没有抽检词条，先写一个再跑。'));
  }

  // 退出码：否决项或错误 → 1；覆盖率低于阈值 → 1
  if (checks.veto > 0 || checks.errors > 0) {
    console.log(C.red(`\n不通过：否决 ${checks.veto}，错误 ${checks.errors}`));
    return 1;
  }
  if (args.minCoverage !== null && report.coverage < args.minCoverage) {
    console.log(C.red(`\n覆盖率 ${report.coverage.toFixed(0)}% 低于阈值 ${args.minCoverage}%`));
    return 1;
  }
  return 0;
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (invokedDirectly) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error(C.red(`错误: ${e.message}`));
      process.exit(1);
    });
}
