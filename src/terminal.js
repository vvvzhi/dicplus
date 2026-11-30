/**
 * 终端输出的唯一 ANSI 色板与显示宽度算法。
 *
 * `src/ui.js` 与 `src/cli/output.js` 各有一份 C / displayWidth：
 * 前者渲染学习界面，后者打印调度表。两份实现一旦不同步，
 * 同一个「评分」在结算页和列表里就会是两个颜色，中文列宽也会错位。
 * 统一到这里，输出模块仍可按用途重导出。
 */

export const C = Object.freeze({
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
});

/**
 * 终端显示宽度：CJK 与全角字符占 2 列。
 * 用 `.length` 对齐中文表格会错位，所以列宽一律按这个算。
 */
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/;

export const displayWidth = (s) =>
  [...String(s)].reduce((w, ch) => w + (WIDE.test(ch) ? 2 : 1), 0);

/** 按显示宽度右填充 */
export const padEndW = (s, width) => String(s) + ' '.repeat(Math.max(0, width - displayWidth(s)));
