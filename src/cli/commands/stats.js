/** `stats`：到期预测 / 保留率 / 顽固词 */

import { loadEntries, loadState, loadHistory } from '../../deck.js';
import {
  DEFAULT_LEECH_THRESHOLD,
  forecast,
  retentionStats,
  collectLeeches,
  formatPct,
} from '../../stats.js';
import { DEFAULT_DESIRED_RETENTION } from '../../fsrs.js';
import { parseFlags, str, num } from '../args.js';
import { C, padEndW, siblingHistoryDir } from '../output.js';

export async function cmdStats(args) {
  const { flags } = parseFlags(args, {
    string: ['--entries', '--state', '--history', '--days', '--leech', '--retention'],
  });

  const entriesDir = str(flags, '--entries', 'data/entries');
  const stateDir = str(flags, '--state', 'data/state');
  const historyDir =
    flags.get('--no-history') === true
      ? null
      : str(flags, '--history', siblingHistoryDir(stateDir));
  const days = Math.max(1, num(flags, '--days', 7));
  const leechThreshold = Math.max(1, num(flags, '--leech', DEFAULT_LEECH_THRESHOLD));
  const target = num(flags, '--retention', DEFAULT_DESIRED_RETENTION);

  const entries = await loadEntries(entriesDir);
  const states = await loadState(stateDir);
  const history = historyDir ? await loadHistory(historyDir) : new Map();

  const forecasted = forecast(states, { days });
  const retention = retentionStats(history);
  const leeches = collectLeeches(states, entries, { threshold: leechThreshold });

  console.log(C.bold('\n学习统计'));
  console.log(
    C.dim(
      `  状态 ${states.size} 张卡 · 历史 ${history.size} 个键` +
        (historyDir ? C.dim(`（${historyDir}）`) : '') +
        ` · 顽固阈值 ${leechThreshold} 次遗忘`,
    ),
  );

  // ---------- 到期预测 ----------
  console.log(C.bold('\n到期预测'));
  if (forecasted.scheduled === 0) {
    console.log(C.dim('  还没有已安排的卡。先跑 study 建立复习节奏。'));
  } else {
    const width = Math.max(...forecasted.buckets.map((b) => b.count), 1);
    for (const b of forecasted.buckets) {
      const label = b.offset === 0 ? '今天' : `+${b.offset} 天`;
      const bar = '█'.repeat(Math.round((b.count / width) * 24));
      console.log(
        `  ${padEndW(label, 7)}${padEndW(String(b.count), 5)}` +
          (b.count ? C.green(bar) : C.dim('·')),
      );
    }
    console.log(
      C.dim(
        `  ${days} 天内 ${forecasted.buckets.reduce((n, b) => n + b.count, 0)} 张` +
          (forecasted.overdue ? `，其中逾期 ${forecasted.overdue} 张` : '') +
          ` · 学习 ${forecasted.learning} / 复习 ${forecasted.reviewing}`,
      ),
    );
  }

  // ---------- 保留率 ----------
  console.log(C.bold('\n保留率'));
  if (retention.reviews === 0) {
    console.log(C.dim('  还没有复习记录（学习步骤不计入）。'));
  } else {
    const gap = retention.retention - target;
    const verdict =
      Math.abs(gap) <= 0.05
        ? C.green('符合预期')
        : gap < 0
          ? C.yellow('低于设定')
          : C.cyan('高于设定');
    console.log(
      `  ${C.bold(formatPct(retention.retention))} ${verdict}` +
        C.dim(`　${retention.reviews} 次复习提取，遗忘 ${retention.again} 次 · 目标 ${formatPct(target, 0)}`),
    );
    for (const t of retention.byType) {
      console.log(
        `  ${C.dim(padEndW(t.type, 13))}${padEndW(formatPct(t.retention), 8)}` +
          C.dim(`${t.reviews} 次，遗忘 ${t.again}`),
      );
    }
    if (gap < -0.05) {
      console.log(
        C.dim('  → 实际遗忘比设定多。要么把目标保留率调高，要么检查这些卡是否编码太弱（见下方顽固词）。'),
      );
    } else if (gap > 0.05) {
      console.log(C.dim('  → 记得比设定牢，间隔可以放长：调低目标保留率反而省时间。'));
    }
  }

  // ---------- 顽固词 ----------
  console.log(C.bold('\n顽固词'));
  if (leeches.length === 0) {
    console.log(C.dim(`  没有遗忘 ${leechThreshold} 次以上的卡。`));
  } else {
    for (const l of leeches) {
      const label = l.sense_id ? `${l.headword}(${l.sense_id})` : l.headword;
      console.log(
        `  ${C.yellow('!')} ${C.bold(padEndW(label, 22))}${padEndW(l.types.join('/') || '—', 30)}` +
          C.yellow(`遗忘 ${l.maxLapses} 次`) +
          C.dim(`　S=${l.stability.toFixed(2)}d`),
      );
      if (l.definition_zh) console.log(`    ${C.dim(l.definition_zh)}`);
      if (l.strategy) {
        const weak = l.reliability === '低';
        console.log(
          `    ${C.dim('记忆策略')} ${weak ? C.yellow(l.strategy) : l.strategy}` +
            C.dim(`（可靠性 ${l.reliability ?? '未标'}）`) +
            (weak ? C.yellow('  ← 谐音/无锚点最常失效，优先换编码') : ''),
        );
      }
    }
    console.log(
      C.dim(
        `\n  顽固不是练得不够：同一张卡忘到 ${leechThreshold} 次，多半是 mnemonic / core_image 没建立连接。` +
          `\n  用 node src/cli.js show <词条> 重看三层卡，换锚点比多刷几遍有效。`,
      ),
    );
  }

  console.log('');
  return 0;
}
