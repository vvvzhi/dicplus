/** `validate`：词条 / 题库校验，含跨词条辨析对称性 */

import { validateEntry, validateMany, validateCardSet, checkContrastSymmetry } from '../../validate.js';
import { C } from '../output.js';
import { expandTargets, printResult, isCardsFile, fileHeadword } from '../common.js';

export async function cmdValidate(targets) {
  if (targets.length === 0) {
    console.error('用法: node src/cli.js validate <file.json|目录> [...]');
    return 1;
  }

  const loaded = await expandTargets(targets);
  if (loaded.length === 0) {
    console.error('参数里的目录没有任何 .json 文件');
    return 1;
  }

  // 词条与题库分开校验；题库能按 headword 找到词条就做交叉比对。
  // 用 headword 建索引而非按位置配对，这样两者放在不同目录也能交叉校验。
  // 文件名也是线索：题库内部写错 headword 时，靠内容索引就找不到词条，
  // 交叉比对会静默跳过——那正是这条规则要防的错误。
  const entryByHeadword = new Map();
  for (const { file, doc } of loaded) {
    if (!Array.isArray(doc?.senses)) continue;
    for (const key of [doc?.headword, fileHeadword(file)]) {
      if (typeof key === 'string' && key) entryByHeadword.set(key, doc);
    }
  }

  // 题库声明的 headword 与实际文件名不一致时，也要提示
  const results = loaded.map(({ file, doc }) => {
    if (!isCardsFile(file, doc)) return validateEntry(doc);

    const fromName = fileHeadword(file);
    const declared = typeof doc?.headword === 'string' ? doc.headword : null;
    const r = validateCardSet(doc, { entry: entryByHeadword.get(declared) ?? entryByHeadword.get(fromName) });

    if (fromName && declared && fromName !== declared) {
      r.errors.push({
        path: 'headword',
        msg: `与文件名不一致：文件名是「${fromName}」，内容写的是「${declared}」`,
      });
      r.ok = false;
    }
    return r;
  });

  results.forEach((r, i) => printResult(loaded[i].file, r));

  // 跨词条检查：辨析必须双向对称
  const entries = loaded.filter(({ doc }) => Array.isArray(doc?.senses)).map(({ doc }) => doc);
  if (entries.length > 1) {
    const sym = checkContrastSymmetry(entries);
    if (sym.warnings.length > 0) {
      console.log(`\n${C.yellow('辨析不对称')} — 查哪个词看到的两套说法不一致：`);
      for (const w of sym.warnings) {
        console.log(`   ${C.yellow('warn ')} ${C.dim(w.path)} ${w.msg}`);
      }
    }
  }

  if (results.length === 1) return results[0].ok ? 0 : 1;

  const ok = results.every((r) => r.ok);
  const failed = results.filter((r) => !r.ok).length;
  const warningCount = results.reduce((n, r) => n + r.warnings.length, 0);
  console.log(
    `\n${ok ? C.green('全部通过') : C.red('存在错误')}：` +
      `${results.length} 条，失败 ${failed}，提示 ${warningCount}`,
  );
  return ok ? 0 : 1;
}
