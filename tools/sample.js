/**
 * 50 词抽检（docs/acceptance.md 的执行器）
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
 */

import { readFile, readdir } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEntry, detectCircular } from '../src/validate.js';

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

function parseArgs(argv) {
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

async function loadSample(list) {
  const file = list ?? join(HERE, 'sample50.json');
  // --list 可以给相对 cwd 的路径，也可以给裸文件名（此时按 tools/ 找）
  let path = file;
  try {
    await readFile(path, 'utf8');
  } catch {
    path = join(HERE, file);
  }
  const doc = JSON.parse(await readFile(path, 'utf8'));
  if (!Array.isArray(doc?.words) || doc.words.length === 0) {
    throw new Error(`${path} 里没有 words 数组`);
  }
  return { ...doc, path };
}

async function loadEntries(dir) {
  let files;
  try {
    files = await readdir(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  const out = [];
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    const doc = JSON.parse(await readFile(join(dir, f), 'utf8'));
    if (doc && typeof doc.headword === 'string' && Array.isArray(doc.senses)) out.push({ file: f, doc });
  }
  return out;
}

// ---------------------------------------------------------------- 判定

/**
 * 一票否决（docs/acceptance.md 第三节）。
 * 这三类命中即判不通过，与其余维度得分无关。
 */
function vetoes(entry) {
  const hits = [];

  // 1. 循环释义（schema 允许，验收不允许）
  for (const [i, s] of (entry.senses ?? []).entries()) {
    const hit = detectCircular(s?.definition_en, entry.headword);
    if (hit) hits.push({ kind: '循环释义', detail: `senses[${i}] 释义含「${hit}」` });
  }

  // 2. 假对等：标「等义词」却没有说明适用边界
  for (const [i, s] of (entry.senses ?? []).entries()) {
    if (s?.translation_type === '等义词' && !String(s?.note ?? '').trim()) {
      hits.push({ kind: '假对等', detail: `senses[${i}] 标为等义词但无 note 说明边界` });
    }
  }

  // 3. 伪数据：词源类锚点但无可核对来源
  const m = entry.memory?.mnemonic;
  if (m?.strategy === '词源理据' && !(entry.meta?.sources?.length > 0)) {
    hits.push({ kind: '伪数据', detail: '用「词源理据」但 meta.sources 为空' });
  }

  return hits;
}

/** 回归清单里的量化指标（acceptance.md 第五节） */
function checklist(entry, result) {
  const first = entry.senses?.[0];
  const l1Blocks = [
    entry.headword,
    entry.phonetics?.brE,
    first?.definition_zh,
    first?.examples?.[0]?.en,
    first?.chunks?.[0],
    entry.memory?.core_image,
  ].filter((v) => typeof v === 'string' && v.trim());

  return {
    errors: result.errors.length,
    warnings: result.warnings.length,
    l1Blocks: l1Blocks.length,
    l1Over: l1Blocks.length > 7,
    seedDrift: result.warnings.some((w) => /偏离较大/.test(w.msg)),
    missingL1Interference: result.warnings.some((w) => /l1_interference/.test(w.msg)),
  };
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
    const bad = d.veto.length > 0 || d.check.errors > 0;
    const mark = d.veto.length > 0 ? C.red('✘ 否决') : d.check.errors > 0 ? C.red('✘ 错误') : C.green('✔');
    console.log(`${mark} ${C.bold(d.word)}${d.check.warnings ? C.dim(`  ${d.check.warnings} 条提示`) : ''}`);

    for (const v of d.veto) {
      vetoCount++;
      console.log(`   ${C.red('一票否决')} ${C.dim(v.kind)} ${v.detail}`);
    }
    if (d.check.errors > 0) errorCount += d.check.errors;

    if (d.check.l1Over) console.log(`   ${C.yellow('warn')} L1 首屏 ${d.check.l1Blocks} 块（应 ≤7）`);
    if (d.check.seedDrift) console.log(`   ${C.yellow('warn')} srs_seed 与 difficulty 偏离较大`);
    if (d.check.missingL1Interference) console.log(`   ${C.yellow('warn')} 缺中文负迁移（本词典核心价值）`);
    void bad;
  }

  return { veto: vetoCount, errors: errorCount };
}

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sample = await loadSample(args.list);
  const entries = await loadEntries(args.entriesDir);
  const listName = basename(sample.path);

  const byHeadword = new Map(entries.map((e) => [e.doc.headword.trim().toLowerCase(), e]));

  const rows = sample.words.map((w) => {
    const hit = byHeadword.get(w.word.toLowerCase());
    return { ...w, done: Boolean(hit), file: hit?.file ?? null };
  });

  const written = rows.filter((r) => r.done);
  const details = written.map((r) => {
    const entry = byHeadword.get(r.word.toLowerCase()).doc;
    const result = validateEntry(entry);
    return { word: r.word, veto: vetoes(entry), check: checklist(entry, result) };
  });

  const coverage = rows.length === 0 ? 0 : (written.length / rows.length) * 100;

  if (args.json) {
    const detailsJson = details.map((d) => ({ word: d.word, veto: d.veto, ...d.check }));
    const checks =
      details.length === 0 ? { veto: 0, errors: 0 } : {
        veto: details.reduce((n, d) => n + d.veto.length, 0),
        errors: details.reduce((n, d) => n + d.check.errors, 0),
      };
    const byDim = {};
    for (const r of rows) {
      byDim[r.dimension] ??= { total: 0, done: 0, missing: [] };
      byDim[r.dimension].total++;
      if (r.done) byDim[r.dimension].done++;
      else byDim[r.dimension].missing.push(r.word);
    }
    console.log(
      JSON.stringify(
        {
          total: rows.length,
          list: listName,
          written: written.length,
          coverage: Number(coverage.toFixed(1)),
          byDimension: byDim,
          veto: checks.veto,
          errors: checks.errors,
          details: detailsJson,
          next: rows.filter((r) => !r.done).slice(0, 10).map((r) => r.word),
        },
        null,
        2,
      ),
    );
    if (checks.veto > 0 || checks.errors > 0) return 1;
    if (args.minCoverage !== null && coverage < args.minCoverage) return 1;
    return 0;
  }

  console.log(C.bold(`\n${listName} 抽检`));
  console.log(
    `  已写 ${C.bold(String(written.length))} / ${rows.length}` +
      `　覆盖率 ${coverage >= 100 ? C.green(`${coverage.toFixed(0)}%`) : `${coverage.toFixed(0)}%`}`,
  );

  reportCoverage(rows);
  reportSuggestions(rows);

  const checks = details.length === 0 ? { veto: 0, errors: 0 } : reportChecks(details);
  if (details.length === 0) {
    console.log(C.dim('\n目录里还没有抽检词条，先写一个再跑。'));
  }

  // 退出码：否决项或错误 → 1；覆盖率低于阈值 → 1
  if (checks.veto > 0 || checks.errors > 0) {
    console.log(C.red(`\n不通过：否决 ${checks.veto}，错误 ${checks.errors}`));
    return 1;
  }
  if (args.minCoverage !== null && coverage < args.minCoverage) {
    console.log(C.red(`\n覆盖率 ${coverage.toFixed(0)}% 低于阈值 ${args.minCoverage}%`));
    return 1;
  }
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error(C.red(`错误: ${e.message}`));
    process.exit(1);
  });
