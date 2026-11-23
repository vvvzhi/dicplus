/**
 * 提示词装配：把 prompts/*.md 按角色拼成 system + user 消息。
 *
 * 这里刻意不直接调模型——装配与调用分离，换模型/换供应商不改提示词逻辑。
 * 调用方拿到 messages 后自行发请求，把返回文本交给 validateEntry 即可。
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PROMPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'prompts');

const cache = new Map();

async function readPrompt(name) {
  if (cache.has(name)) return cache.get(name);
  const text = await readFile(join(PROMPTS_DIR, name), 'utf8');
  cache.set(name, text);
  return text;
}

/** 角色 → 需要的子提示词 */
export const ROLES = Object.freeze({
  entry: ['10_entry_generator.md'],
  cards: ['20_memory_cards.md'],
  contrast: ['30_synonym_contrast.md'],
  review: ['40_bilingual_reviewer.md'],
});

/**
 * 装配 messages。
 * @param {'entry'|'cards'|'contrast'|'review'} role
 * @param {object} input  传给模型的输入对象
 * @param {{extra?: string}} [opts]
 * @returns {Promise<Array<{role:'system'|'user', content:string}>>}
 */
export async function buildMessages(role, input, opts = {}) {
  const subs = ROLES[role];
  if (!subs) throw new Error(`未知角色：${role}，可选 ${Object.keys(ROLES).join(' / ')}`);

  const master = await readPrompt('00_master_system.md');
  const parts = [master.trim()];
  for (const f of subs) parts.push((await readPrompt(f)).trim());
  if (opts.extra) parts.push(opts.extra.trim());

  const schema = await readFile(join(PROMPTS_DIR, '..', 'schema', 'entry.schema.json'), 'utf8');

  const userParts = [`## 输入\n\n\`\`\`json\n${JSON.stringify(input, null, 2)}\n\`\`\``];
  if (role === 'entry') {
    userParts.push(`## 目标 Schema\n\n\`\`\`json\n${schema}\n\`\`\``);
  }
  userParts.push('严格按上述规则输出。只输出要求的格式，不要解释。');

  return [
    { role: 'system', content: parts.join('\n\n---\n\n') },
    { role: 'user', content: userParts.join('\n\n') },
  ];
}

/** 从模型返回文本中提取 JSON（容忍 ```json 围栏与前后噪声） */
export function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) {
    throw new Error('返回文本中找不到 JSON 对象');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}
