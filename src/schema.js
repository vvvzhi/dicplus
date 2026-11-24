/**
 * 极简 JSON Schema 校验器（draft 2020-12 子集，零依赖）。
 *
 * 为什么自己写：schema 只用了很有限的关键字，引入 ajv 不值得；
 * 更重要的是——校验器和 schema 必须是同一份规则，否则两边迟早漂移。
 * 现在 schema 是结构的唯一事实源，validate.js 只负责语义与质量问题。
 *
 * 支持的关键字：type / enum / const / required / properties /
 * additionalProperties / items / minItems / maxItems / minLength / maxLength /
 * minimum / maximum / exclusiveMinimum / exclusiveMaximum / pattern /
 * anyOf / oneOf / allOf / $ref（仅本地 #/ 引用，含 $defs）
 *
 * 不支持（也不需要）：远程引用、format、dependentSchemas、if/then/else、
 * unevaluatedProperties、patternProperties 等。
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SCHEMA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'schema');

const cache = new Map();

/** 读取 schema/*.json */
export function loadSchema(filename) {
  if (cache.has(filename)) return cache.get(filename);
  const schema = JSON.parse(readFileSync(join(SCHEMA_DIR, filename), 'utf8'));
  cache.set(filename, schema);
  return schema;
}

export const entrySchema = () => loadSchema('entry.schema.json');
export const cardsSchema = () => loadSchema('cards.schema.json');

// ---------------------------------------------------------------- 工具

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** 路径拼接：根为空，属性用点，索引用方括号 */
export function joinPath(path, key) {
  return path ? `${path}.${key}` : String(key);
}

function actualType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value; // object | string | number | boolean
}

function matchesType(value, type) {
  const t = actualType(value);
  if (type === 'integer') return t === 'number' && Number.isInteger(value);
  if (type === 'number') return t === 'number' && Number.isFinite(value);
  return t === type;
}

const TYPE_LABEL = {
  object: '对象',
  array: '数组',
  string: '字符串',
  number: '数字',
  integer: '整数',
  boolean: '布尔值',
  null: 'null',
};

function sameValue(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a === 'object') return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

function resolveRef(ref, root) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return null;
  return ref
    .slice(2)
    .split('/')
    .reduce((acc, seg) => (acc == null ? acc : acc[seg.replace(/~1/g, '/').replace(/~0/g, '~')]), root);
}

// ---------------------------------------------------------------- 校验

/**
 * 按 schema 校验实例。
 * @param {unknown} value
 * @param {object} schema
 * @param {{root?: object}} [options]  root 用于解析 $ref，默认就是 schema 本身
 * @returns {Array<{path: string, message: string, keyword: string}>}
 */
export function validateAgainstSchema(value, schema, options = {}) {
  const root = options.root ?? schema;
  const errors = [];
  walk(value, schema, '', errors, root);
  return errors;
}

function walk(value, schema, path, errors, root) {
  if (schema === true || schema == null) return;
  if (schema === false) {
    errors.push({ path: path || '$', message: '此处不允许任何值', keyword: 'false' });
    return;
  }

  if (schema.$ref) {
    const target = resolveRef(schema.$ref, root);
    if (target) {
      walk(value, target, path, errors, root);
      return;
    }
  }

  const at = path || '$';

  // --- 组合关键字 ---
  if (Array.isArray(schema.allOf)) {
    for (const sub of schema.allOf) walk(value, sub, path, errors, root);
  }
  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((sub) => validateAgainstSchema(value, sub, { root }).length === 0);
    if (!ok) errors.push({ path: at, message: '不匹配 anyOf 中任一分支', keyword: 'anyOf' });
  }
  if (Array.isArray(schema.oneOf)) {
    const count = schema.oneOf.filter(
      (sub) => validateAgainstSchema(value, sub, { root }).length === 0,
    ).length;
    if (count !== 1) {
      errors.push({ path: at, message: `oneOf 要求恰好匹配 1 支，实际 ${count} 支`, keyword: 'oneOf' });
    }
  }

  // --- type ---
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      const want = types.map((t) => TYPE_LABEL[t] ?? t).join(' 或 ');
      const got = TYPE_LABEL[actualType(value)] ?? actualType(value);
      errors.push({ path: at, message: `应为${want}，实际是${got}`, keyword: 'type' });
      return; // 类型不对，后续关键字无意义
    }
  }

  // --- const / enum ---
  if (hasOwn(schema, 'const') && !sameValue(value, schema.const)) {
    errors.push({
      path: at,
      message: `必须等于 ${JSON.stringify(schema.const)}`,
      keyword: 'const',
    });
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((v) => sameValue(value, v))) {
    errors.push({
      path: at,
      message: `取值必须是 ${schema.enum.map((v) => JSON.stringify(v)).join(' / ')} 之一`,
      keyword: 'enum',
    });
  }

  // --- 字符串 ---
  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      errors.push({
        path: at,
        message: `长度至少 ${schema.minLength}（当前 ${value.length}）`,
        keyword: 'minLength',
      });
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      errors.push({
        path: at,
        message: `长度最多 ${schema.maxLength}（当前 ${value.length}）`,
        keyword: 'maxLength',
      });
    }
    if (typeof schema.pattern === 'string') {
      let re = null;
      try {
        re = new RegExp(schema.pattern, 'u');
      } catch {
        re = null;
      }
      if (re && !re.test(value)) {
        errors.push({
          path: at,
          message: `不符合格式 ${schema.pattern}`,
          keyword: 'pattern',
        });
      }
    }
  }

  // --- 数字 ---
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      errors.push({ path: at, message: `不得小于 ${schema.minimum}（当前 ${value}）`, keyword: 'minimum' });
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      errors.push({ path: at, message: `不得大于 ${schema.maximum}（当前 ${value}）`, keyword: 'maximum' });
    }
    if (typeof schema.exclusiveMinimum === 'number' && !(value > schema.exclusiveMinimum)) {
      errors.push({
        path: at,
        message: `必须大于 ${schema.exclusiveMinimum}（当前 ${value}）`,
        keyword: 'exclusiveMinimum',
      });
    }
    if (typeof schema.exclusiveMaximum === 'number' && !(value < schema.exclusiveMaximum)) {
      errors.push({
        path: at,
        message: `必须小于 ${schema.exclusiveMaximum}（当前 ${value}）`,
        keyword: 'exclusiveMaximum',
      });
    }
  }

  // --- 数组 ---
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      errors.push({
        path: at,
        message: `至少 ${schema.minItems} 项（当前 ${value.length}）`,
        keyword: 'minItems',
      });
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      errors.push({
        path: at,
        message: `最多 ${schema.maxItems} 项（当前 ${value.length}）`,
        keyword: 'maxItems',
      });
    }
    if (schema.items) {
      value.forEach((item, i) => {
        walk(item, schema.items, `${at === '$' ? '' : at}[${i}]`, errors, root);
      });
    }
  }

  // --- 对象 ---
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!hasOwn(value, key)) {
          errors.push({
            path: joinPath(path, key),
            message: '缺少必填字段',
            keyword: 'required',
          });
        }
      }
    }

    const props = schema.properties ?? {};
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!hasOwn(props, key)) {
          errors.push({
            path: joinPath(path, key),
            message: 'schema 未定义该字段（additionalProperties: false）',
            keyword: 'additionalProperties',
          });
        }
      }
    }

    for (const [key, sub] of Object.entries(props)) {
      if (!hasOwn(value, key)) continue;
      walk(value[key], sub, joinPath(path, key), errors, root);
    }

    if (typeof schema.additionalProperties === 'object' && schema.additionalProperties !== null) {
      for (const key of Object.keys(value)) {
        if (hasOwn(props, key)) continue;
        walk(value[key], schema.additionalProperties, joinPath(path, key), errors, root);
      }
    }
  }
}

/** 便于人读的格式化 */
export function formatSchemaErrors(errors) {
  return errors.map((e) => `${e.path}: ${e.message}`).join('\n');
}
