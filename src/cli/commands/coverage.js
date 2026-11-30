/** `coverage`：题库覆盖度（只报告，不校验、不阻断） */

import { loadEntries, loadCardSets } from '../../deck.js';
import { coverageReport, worstSenses, CARD_TYPES } from '../../coverage.js';
import { formatPct } from '../../stats.js';
import { parseFlags, str, num } from '../args.js';
import { C, padEndW } from '../output.js';

export async function cmdCoverage(args) {
  const { flags } = parseFlags(args, { string: ['--entries', '--cards', '--top', '--missing'] });

  const entriesDir = str(flags, '--entries', 'data/entries');
  const cardsDir = str(flags, '--cards', 'data/cardsets');
  const top = Math.max(1, num(flags, '--top', 15));
  const only = str(flags, '--missing');

  if (only && !CARD_TYPES.includes(only)) {
    console.error(C.red(`--missing 只接受 ${CARD_TYPES.join(' / ')}`));
    return 1;
  }

  const entries = await loadEntries(entriesDir);
  const cardSets = await loadCardSets(cardsDir);
  const report = coverageReport(entries, cardSets);

  console.log(C.bold('\n题库覆盖度'));
  console.log(
    C.dim(
      `  ${entries.length} 个词条 · ${report.totalSenses} 个义项` +
        ` · 三态齐全 ${report.completeSenses} 个（${formatPct(report.completeSenses / Math.max(1, report.totalSenses), 0)}）`,
    ),
  );

  console.log(C.bold('\n按题型'));
  for (const t of CARD_TYPES) {
    const { have, total } = report.byType[t];
    const pct = total === 0 ? 0 : have / total;
    const bar = '█'.repeat(Math.round(pct * 24));
    console.log(
      `  ${padEndW(t, 14)}${padEndW(`${have}/${total}`, 9)}` +
        C.green(bar) + C.dim('·'.repeat(24 - Math.round(pct * 24))) +
        `  ${formatPct(pct, 0)}`,
    );
  }

  const gaps = worstSenses(report, { limit: Infinity }).filter((r) => !only || r.missing.includes(only));
  console.log(C.bold(`\n缺口最大的义项${only ? `（缺 ${only}）` : ''}`));
  if (gaps.length === 0) {
    console.log(C.green('  没有缺口。'));
  } else {
    for (const g of gaps.slice(0, top)) {
      console.log(
        `  ${C.bold(padEndW(g.headword, 22))}${padEndW(g.sense, 6)}` +
          C.yellow(`缺 ${g.missing.join(' / ')}`),
      );
    }
    if (gaps.length > top) {
      console.log(C.dim(`  ……另有 ${gaps.length - top} 个，加 --top 显示更多。`));
    }
    console.log(
      C.dim(
        '\n  缺 production 的义项多半是「只学认、不用产出」的旧数据；缺 collocation 的义项' +
          '\n  是搭配这一层没考过。补齐顺序建议：先补缺两格以上的，再补新批次。',
      ),
    );
  }

  console.log('');
  return 0;
}
