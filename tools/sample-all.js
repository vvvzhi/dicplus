/**
 * 全部词表抽检（清单驱动）。
 *
 * CI 原先为每份词表写一条 step（49 条），每扩一批就要手工加一行——漏加不会失败，
 * 加错路径才会。现在只认 `tools/manifest.json`：
 *
 *   node tools/sample-all.js                    # 全部词表，门槛 100%
 *   node tools/sample-all.js --min-coverage 100
 *   node tools/sample-all.js --only batch48,batch49
 *   node tools/sample-all.js --json
 *
 * 判定规则不在这里：复用 `tools/sample.js` 导出的 evaluateList / reportPassed，
 * 保证单份抽检与全量抽检永远同一套标准。
 */

import { readFile } from 'node:fs/promises';
import { loadWordList, loadEntryDocs, evaluateList, reportPassed } from './sample.js';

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

function parseArgs(argv) {
  const flags = new Map();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--min-coverage' || a === '--only' || a === '--entries') flags.set(a, argv[++i]);
    else if (a.startsWith('-')) flags.set(a, true);
  }
  return {
    entriesDir: flags.get('--entries') ?? 'data/entries',
    minCoverage: flags.has('--min-coverage') ? Number(flags.get('--min-coverage')) : 100,
    only: typeof flags.get('--only') === 'string' ? flags.get('--only').split(',').map((s) => s.trim()).filter(Boolean) : null,
    json: flags.get('--json') === true,
  };
}

export async function loadManifest(file = 'tools/manifest.json') {
  const text = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} 不是合法 JSON：${e.message}`);
  }
  if (!Array.isArray(doc?.lists) || doc.lists.length === 0) {
    throw new Error(`${file} 里没有 lists 数组`);
  }
  return doc;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifest = await loadManifest();
  const entries = await loadEntryDocs(args.entriesDir);

  const lists = args.only ? manifest.lists.filter((l) => args.only.includes(l.id)) : manifest.lists;
  if (lists.length === 0) {
    console.error(C.red(`--only 没有匹配到任何词表：${args.only.join(',')}`));
    return 1;
  }

  const reports = [];
  for (const item of lists) {
    const list = await loadWordList(item.file);
    const report = evaluateList({ list, entries });
    reports.push({ id: item.id, kind: item.kind, ...report, passed: reportPassed(report, args.minCoverage) });
  }

  const failed = reports.filter((r) => !r.passed);
  const totalWords = reports.reduce((n, r) => n + r.total, 0);
  const totalWritten = reports.reduce((n, r) => n + r.written, 0);

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          lists: reports.length,
          minCoverage: args.minCoverage,
          totalWords,
          totalWritten,
          failed: failed.map((r) => r.id),
          reports: reports.map((r) => ({
            id: r.id,
            kind: r.kind,
            total: r.total,
            written: r.written,
            coverage: r.coverage,
            veto: r.veto,
            errors: r.errors,
            passed: r.passed,
            next: r.next,
          })),
        },
        null,
        2,
      ),
    );
    return failed.length === 0 ? 0 : 1;
  }

  console.log(C.bold(`\n全部词表抽检（${reports.length} 份，门槛 ${args.minCoverage}%）`));
  console.log(C.dim(`${padEndW('词表', 14)}${padEndW('已写/总数', 12)}${padEndW('覆盖', 8)}${padEndW('否决', 7)}状态`));
  for (const r of reports) {
    const cov = r.coverage >= 100 ? C.green('100%') : `${r.coverage}%`;
    const mark = r.passed ? C.green('✔') : C.red('✘');
    const why = r.veto > 0 ? C.red(`否决 ${r.veto}`) : r.errors > 0 ? C.red(`错误 ${r.errors}`) : C.dim('—');
    console.log(
      padEndW(r.id, 14) +
        padEndW(`${r.written}/${r.total}`, 12) +
        padEndW(cov, 8) +
        padEndW(why, 7) +
        mark,
    );
  }

  console.log(
    C.dim(`\n合计 ${totalWritten}/${totalWords} 个词已写，${reports.length} 份词表各自独立计覆盖率。`),
  );

  if (failed.length > 0) {
    console.log(C.red(`\n不通过：${failed.map((r) => r.id).join('、')}`));
    for (const r of failed) {
      if (r.veto > 0 || r.errors > 0) continue;
      console.log(C.red(`  ${r.id} 覆盖率 ${r.coverage}% 低于 ${args.minCoverage}%`));
      if (r.next.length) console.log(C.dim(`    还差：${r.next.join('、')}`));
    }
    return 1;
  }

  console.log(C.green('\n全部通过。\n'));
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error(C.red(`错误: ${e.message}`));
    process.exit(1);
  });
