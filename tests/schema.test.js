import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { entrySchema, validateAgainstSchema } from '../src/schema.js';
import { validateEntry } from '../src/validate.js';
import { fieldKey } from '../src/queue.js';

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));
const base = async () => structuredClone(await load('../examples/bargain.entry.json'));

const paths = (errors) => errors.map((e) => e.path);
const has = (errors, path, re) =>
  errors.some((e) => e.path === path && (!re || re.test(e.message)));

test('schema 校验器：$ref 可解析 ($defs)', () => {
  const schema = {
    $defs: { name: { type: 'string', minLength: 2 } },
    type: 'object',
    properties: { a: { $ref: '#/$defs/name' } },
  };
  assert.deepEqual(validateAgainstSchema({ a: 'ok' }, schema), []);
  assert.equal(validateAgainstSchema({ a: 'x' }, schema).length, 1);
});

test('schema 校验器：required / additionalProperties', () => {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['a'],
    properties: { a: { type: 'number' } },
  };
  const missing = validateAgainstSchema({}, schema);
  assert.ok(has(missing, 'a', /缺少必填字段/));

  const extra = validateAgainstSchema({ a: 1, b: 2 }, schema);
  assert.ok(has(extra, 'b', /未定义该字段/));
});

test('schema 校验器：type / enum / const / pattern', () => {
  const schema = {
    type: 'object',
    properties: {
      n: { type: 'integer' },
      e: { enum: ['x', 'y'] },
      c: { const: 'fixed' },
      p: { type: 'string', pattern: '^\\d+$' },
    },
  };
  const errs = validateAgainstSchema({ n: 1.5, e: 'z', c: 'nope', p: 'abc' }, schema);
  assert.ok(has(errs, 'n', /应为整数/));
  assert.ok(has(errs, 'e', /取值必须是/));
  assert.ok(has(errs, 'c', /必须等于/));
  assert.ok(has(errs, 'p', /不符合格式/));
});

test('schema 校验器：minLength / minItems / minimum / maximum', () => {
  const schema = {
    type: 'object',
    properties: {
      s: { type: 'string', minLength: 3 },
      a: { type: 'array', minItems: 2, items: { type: 'number' } },
      v: { type: 'number', minimum: 0, maximum: 5 },
    },
  };
  const errs = validateAgainstSchema({ s: 'ab', a: [1], v: 9 }, schema);
  assert.ok(has(errs, 's', /长度至少 3/));
  assert.ok(has(errs, 'a', /至少 2 项/));
  assert.ok(has(errs, 'v', /不得大于 5/));
});

test('schema 校验器：数组项路径带下标', () => {
  const schema = { type: 'array', items: { type: 'string', minLength: 2 } };
  const errs = validateAgainstSchema(['ok', 'x'], schema);
  assert.equal(errs.length, 1);
  assert.equal(errs[0].path, '[1]');
});

test('schema 校验器：anyOf / oneOf', () => {
  const anyOf = { anyOf: [{ type: 'string' }, { type: 'number' }] };
  assert.deepEqual(validateAgainstSchema('a', anyOf), []);
  assert.deepEqual(validateAgainstSchema(1, anyOf), []);
  assert.equal(validateAgainstSchema(true, anyOf).length, 1);

  const oneOf = { oneOf: [{ type: 'number' }, { type: 'integer' }] };
  assert.deepEqual(validateAgainstSchema(1.5, oneOf), []);
  // 1 同时满足 number 与 integer，oneOf 要求恰好一支
  assert.ok(validateAgainstSchema(1, oneOf).length >= 1);
});

test('schema 校验器：类型错时不再报后续关键字（避免噪声）', () => {
  const schema = { type: 'string', minLength: 10, pattern: '^z' };
  const errs = validateAgainstSchema(42, schema);
  assert.equal(errs.length, 1);
  assert.equal(errs[0].keyword, 'type');
});

test('entry schema：示例词条完全通过', async () => {
  assert.deepEqual(validateAgainstSchema(await base(), entrySchema()), []);
});

test('entry schema：semantic_field 是必填项', async () => {
  const e = await base();
  delete e.semantic_field;
  const errs = validateAgainstSchema(e, entrySchema());
  assert.ok(has(errs, 'semantic_field', /缺少必填字段/));

  // 校验入口也必须报错（不能只靠 schema 单测）
  const r = validateEntry(e);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.path === 'semantic_field'));
});

test('entry schema：semantic_field 必须是规范小写英文', async () => {
  const e = await base();
  e.semantic_field = 'Money & Trade';
  const errs = validateAgainstSchema(e, entrySchema());
  assert.ok(has(errs, 'semantic_field', /不符合格式/));
});

test('entry schema：未知顶层字段被拒绝', async () => {
  const e = await base();
  e.extra = 1;
  const r = validateEntry(e);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.path === 'extra' && /未定义/.test(x.msg)));
});

test('entry schema：嵌套缺字段能被定位', async () => {
  const e = await base();
  delete e.senses[0].examples[0].zh;
  const r = validateEntry(e);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.path === 'senses[0].examples[0].zh' && /缺少必填字段/.test(x.msg)));
});

test('entry schema：义项 id 不得含连续点', async () => {
  const e = await base();
  e.senses[0].id = 's..1';
  const errs = validateAgainstSchema(e, entrySchema());
  assert.ok(has(errs, 'senses[0].id', /不符合格式/));
});

test('语义场过宽 → 警告但不阻断', async () => {
  const e = await base();
  e.semantic_field = 'general';
  const r = validateEntry(e);
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.path === 'semantic_field' && /过宽/.test(w.msg)));
});

test('语义场等于词头 → 警告（每个词自成一类，交错失效）', async () => {
  const e = await base();
  e.semantic_field = 'bargain';
  const r = validateEntry(e);
  assert.ok(r.warnings.some((w) => w.path === 'semantic_field' && /不应等于词头/.test(w.msg)));
});

test('fieldKey：顶层 semantic_field 优先于旧位置', () => {
  assert.equal(
    fieldKey({ entry: { semantic_field: 'money', memory: { semantic_field: 'food' } } }),
    'money',
  );
  assert.equal(fieldKey({ entry: { memory: { semantic_field: 'food' } } }), 'food', '旧数据仍可用');
  assert.equal(fieldKey({ entry: { headword: 'Apple' } }), 'a', '缺省回退到首字母');
});

test('交错练习对真实词条生效（不再退化为首字母）', async () => {
  const { interleave } = await import('../src/queue.js');
  const entries = await Promise.all(
    ['apple', 'banana', 'cherry', 'date'].map(async (w) => {
      const e = await base();
      e.headword = w;
      e.semantic_field = w === 'date' ? 'time' : 'fruit';
      return { entry: e };
    }),
  );
  const out = interleave(entries, fieldKey, 2);

  // 三个 fruit + 一个 time：任何时候都不许出现 3 个连续 fruit
  for (let i = 2; i < out.length; i++) {
    const run = [out[i - 2], out[i - 1], out[i]].map(fieldKey);
    assert.equal(new Set(run).size === 1, false, `第 ${i - 2}–${i} 项语义场全为 ${run[0]}`);
  }
  assert.equal(out.length, 4, '交错不应丢卡');
});
