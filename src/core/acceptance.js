/**
 * 验收规则（docs/acceptance.md 第三节与第五节的可执行版本）。
 *
 * 为什么单独成层：`validate.js` 回答「这条数据能不能入库」，验收回答
 * 「这条数据算不算合格产出」。两者标准不同——循环释义在 schema 层是合法的
 * （它只是措辞问题），在验收层是一票否决。混在一起会出现两种坏结果：
 *
 *  - 把验收规则塞进 validateEntry → 所有旧数据一起报 warning，`0 warning` 门槛失效；
 *  - 把验收规则留在 tools/sample.js → 任何新脚本（sample-all、CI、未来的人工复核页）
 *    都得再抄一遍，规则一定会漂移。
 *
 * 所以这里只放纯函数，不读文件、不打印、不退出：
 *  `vetoes`      三类一票否决
 *  `checklist`   回归清单的量化指标
 *  `accept`      合并成一条验收结论
 */

import { validateEntry, detectCircular } from '../validate.js';

/**
 * 一票否决（docs/acceptance.md 第三节）。
 *
 * 三类命中即判不通过，与其余维度得分无关：
 *  1. 循环释义——`definition_en` 含被释词或其屈折形式；
 *  2. 假对等——标「等义词」却没有 note 交代适用边界；
 *  3. 伪数据——用「词源理据」但 `meta.sources` 为空。
 *
 * @param {object} entry
 * @returns {Array<{kind: string, detail: string}>}
 */
export function vetoes(entry) {
  const hits = [];

  for (const [i, s] of (entry?.senses ?? []).entries()) {
    const hit = detectCircular(s?.definition_en, entry.headword);
    if (hit) hits.push({ kind: '循环释义', detail: `senses[${i}] 释义含「${hit}」` });
  }

  for (const [i, s] of (entry?.senses ?? []).entries()) {
    if (s?.translation_type === '等义词' && !String(s?.note ?? '').trim()) {
      hits.push({ kind: '假对等', detail: `senses[${i}] 标为等义词但无 note 说明边界` });
    }
  }

  const m = entry?.memory?.mnemonic;
  if (m?.strategy === '词源理据' && !(entry?.meta?.sources?.length > 0)) {
    hits.push({ kind: '伪数据', detail: '用「词源理据」但 meta.sources 为空' });
  }

  return hits;
}

/**
 * 回归清单的量化指标（acceptance.md 第五节）。
 *
 * L1 首屏块数复用与 validateEntry 相同的口径：词头、音标、首个中文释义、
 * 首个例句、首个搭配、核心画面。两处口径必须一致，否则「校验说 7 块、
 * 验收说 8 块」这种自相矛盾会让人干脆两边都不信。
 *
 * @param {object} entry
 * @param {{errors: object[], warnings: object[]}} result  validateEntry 的返回
 */
export function checklist(entry, result) {
  const first = entry?.senses?.[0];
  const l1Blocks = [
    entry?.headword,
    entry?.phonetics?.brE,
    first?.definition_zh,
    first?.examples?.[0]?.en,
    first?.chunks?.[0],
    entry?.memory?.core_image,
  ].filter((v) => typeof v === 'string' && v.trim());

  const warnings = result?.warnings ?? [];
  return {
    errors: result?.errors?.length ?? 0,
    warnings: warnings.length,
    l1Blocks: l1Blocks.length,
    l1Over: l1Blocks.length > 7,
    seedDrift: warnings.some((w) => /偏离较大/.test(w.msg)),
    missingL1Interference: warnings.some((w) => /l1_interference/.test(w.msg)),
  };
}

/**
 * 一条词条的完整验收结论。
 *
 * @param {object} entry
 * @returns {{headword: string|null, ok: boolean, veto: Array<{kind: string, detail: string}>,
 *            errors: number, warnings: number, l1Blocks: number, l1Over: boolean,
 *            seedDrift: boolean, missingL1Interference: boolean}}
 */
export function accept(entry) {
  const result = validateEntry(entry);
  const check = checklist(entry, result);
  const veto = vetoes(entry);
  return {
    headword: entry?.headword ?? null,
    ok: veto.length === 0 && check.errors === 0,
    veto,
    ...check,
  };
}

/**
 * 汇总一组验收结论，给出与 `tools/sample.js --json` 相同的字段。
 *
 * @param {Array<ReturnType<typeof accept>>} results
 */
export function summarize(results) {
  return {
    veto: results.reduce((n, r) => n + r.veto.length, 0),
    errors: results.reduce((n, r) => n + r.errors, 0),
    warnings: results.reduce((n, r) => n + r.warnings, 0),
    failed: results.filter((r) => !r.ok).length,
  };
}

/** 验收是否通过：否决与错误都为 0。 */
export function passes(results) {
  return results.every((r) => r.ok);
}

export { validateEntry, detectCircular };
