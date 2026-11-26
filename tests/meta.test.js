// 元测试：守住那些「本地能过、CI 会挂」的环境差异。
// 这类问题只有换 Node 版本才暴露，用一条断言把它钉死在仓库里。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('npm test 不能给 node --test 传目录参数', () => {
  // Node 22.13（CI 与 engines 的下限）会把 `node --test tests/` 里的路径当成待
  // require 的模块，直接 MODULE_NOT_FOUND；Node 24+ 才支持目录参数。CI 只跑
  // 22.13，本地跑 26 就永远看不到这个问题——所以这里显式挡住。
  const script = pkg.scripts?.test ?? '';
  assert.match(script, /^node --test\s*$/, `npm test 应写成 "node --test"，当前是 "${script}"`);
});

test('engines 下限与 CI 的 node-version 一致', async () => {
  const ci = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const floor = />=\s*(\d+(?:\.\d+)?)/.exec(pkg.engines?.node ?? '')?.[1];
  assert.ok(floor, `engines.node 应写出下限，当前是 "${pkg.engines?.node}"`);
  assert.match(
    ci,
    new RegExp(`node-version:\\s*['"]?${floor.replace('.', '\\.')}`),
    `CI 的 node-version 应与 engines 下限 ${floor} 一致`,
  );
});
