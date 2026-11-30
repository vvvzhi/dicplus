/**
 * 终端输出的共用件：颜色、显示宽度、表格对齐、日期与间隔格式。
 *
 * 这些原本散在 cli.js 顶部，被 validate / stats / coverage / export 各用一遍。
 * 拆出来之后各命令只关心「打印什么」，不再各自复制一份 ANSI 转义序列。
 */

export const C = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

export const GRADE_NAME = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

/**
 * 终端显示宽度：CJK 与全角字符占 2 列。
 * 用 `.length` 对齐中文表格会错位，所以列宽一律按这个算。
 */
export const displayWidth = (s) =>
  [...String(s)].reduce(
    (w, ch) =>
      w + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1),
    0,
  );

/** 按显示宽度右填充 */
export const padEndW = (s, width) => String(s) + ' '.repeat(Math.max(0, width - displayWidth(s)));

/** 日期显示：学习步骤是分钟级，同一天内必须能区分 */
export const fmtDate = (d, withTime = false) =>
  withTime ? d.toISOString().slice(0, 16).replace('T', ' ') : d.toISOString().slice(0, 10);

/** 学习期显示分钟，复习期显示天 */
export function fmtInterval(s) {
  if (s.state === 'learning' && s.intervalMinutes != null) return `${s.intervalMinutes} 分钟`;
  return `${s.intervalDays} 天`;
}

/**
 * 状态目录的兄弟目录放历史：`data/state` → `data/history`，其它名字加后缀。
 *
 * 这样只给一个 `--state` 就能同时定位两者，用户不必记两个路径。
 */
export function siblingHistoryDir(stateDir) {
  const sep = stateDir.includes('\\') ? '\\' : '/';
  const parts = stateDir.split(/[\\/]/).filter(Boolean);
  if (parts.length === 0) return 'history';
  if (parts[parts.length - 1] === 'state') {
    parts[parts.length - 1] = 'history';
  } else {
    parts[parts.length - 1] += '-history';
  }
  const joined = parts.join(sep);
  return stateDir.startsWith(sep) ? sep + joined : joined;
}

const COLUMNS = [
  { key: 'step', header: '次', width: 5 },
  { key: 'grade', header: '评分', width: 8 },
  { key: 'phase', header: '阶段', width: 11 },
  { key: 'due', header: '到期日', width: 13 },
  { key: 'interval', header: '间隔', width: 11 },
  { key: 'stability', header: 'S(天)', width: 9 },
  { key: 'difficulty', header: 'D', width: 7 },
];

/** 打印 FSRS 调度表（plan / demo 共用） */
export function printScheduleTable(steps) {
  console.log(COLUMNS.map((c) => padEndW(c.header, c.width)).join(''));
  for (const s of steps) {
    console.log(
      [
        padEndW(s.step, 5),
        padEndW(GRADE_NAME[s.grade], 8),
        padEndW(s.state ?? '-', 11),
        padEndW(fmtDate(s.due, s.state === 'learning'), s.state === 'learning' ? 18 : 13),
        padEndW(fmtInterval(s), 11),
        padEndW(s.stability.toFixed(2), 9),
        padEndW(s.difficulty.toFixed(2), 7),
      ].join(''),
    );
  }
}
