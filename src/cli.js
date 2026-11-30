#!/usr/bin/env node
/**
 * DicPlus CLI 入口
 *
 *   node src/cli.js validate <file.json|目录> [...]
 *   node src/cli.js show <file.json>
 *   node src/cli.js plan <file.json> [--grades 3,3,2,1,3]
 *   node src/cli.js export <entry.json> [cards.json] [-o out.apkg] [--deck 名称] [--inspect]
 *   node src/cli.js study [--entries 目录] [--cards 目录] [--state 目录] [--max-new 10 | --all-new] [--dry-run]
 *   node src/cli.js stats [--state 目录] [--days 7] [--leech 4] [--retention 0.9]
 *   node src/cli.js coverage [--entries 目录] [--cards 目录] [--top 20]
 *   node src/cli.js demo
 *
 * 命令实现放在 src/cli/commands/，共用件放在 src/cli/。
 * 这里只做派发与统一的错误出口；新增命令时只改本文件的分发表。
 */

import { C } from './cli/output.js';
import { cmdValidate } from './cli/commands/validate.js';
import { cmdDemo, cmdShow, cmdPlan } from './cli/commands/simple.js';
import { cmdStats } from './cli/commands/stats.js';
import { cmdCoverage } from './cli/commands/coverage.js';
import { cmdStudy } from './cli/commands/study.js';
import { cmdExport } from './cli/commands/export.js';

const USAGE =
  'DicPlus CLI\n' +
  '  用法:\n' +
  '    validate <file|目录...>                  校验词条/题库，目录取其下 .json\n' +
  '    show <file>                              渲染三层卡片\n' +
  '    plan <file> [--grades 1,2,3,4]           调度预览\n' +
  '    study [--entries d] [--cards d] [--state d] [--max-new n | --all-new] [--dry-run]\n' +
  '    stats [--state d] [--history d] [--days 7] [--leech 4] [--retention 0.9]\n' +
  '    coverage [--entries d] [--cards d] [--top 15] [--missing 题型]   题库覆盖度（只报告）\n' +
  '    export <entry> [cards] [-o out.apkg] [--deck 名称] [--inspect]\n' +
  '    demo                                     FSRS 演示';

const [cmd, ...rest] = process.argv.slice(2);

try {
  let code = 1;
  if (cmd === 'validate') code = await cmdValidate(rest);
  else if (cmd === 'demo') code = cmdDemo();
  else if (cmd === 'show') {
    if (!rest[0]) console.error('用法: node src/cli.js show <file.json>');
    else code = await cmdShow(rest[0]);
  } else if (cmd === 'plan') {
    const file = rest[0];
    const gi = rest.indexOf('--grades');
    const grades = gi >= 0 ? rest[gi + 1] : undefined;
    if (!file) {
      console.error('用法: node src/cli.js plan <file.json> [--grades 3,3,1,3]');
    } else {
      code = await cmdPlan(file, grades);
    }
  } else if (cmd === 'export') {
    code = await cmdExport(rest);
  } else if (cmd === 'study') {
    code = await cmdStudy(rest);
  } else if (cmd === 'stats') {
    code = await cmdStats(rest);
  } else if (cmd === 'coverage') {
    code = await cmdCoverage(rest);
  } else {
    console.log(USAGE);
    code = cmd ? 1 : 0;
  }
  process.exit(code);
} catch (e) {
  console.error(C.red(`错误: ${e.message}`));
  process.exit(1);
}
