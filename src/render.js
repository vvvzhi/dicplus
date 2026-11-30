/**
 * 词条渲染：把 entry JSON 渲染成「三层折叠」的 Markdown 卡片。
 *
 * L1 首屏  新信息块 ≤7，只给最必要的
 * L2 展开  全部义项 / 搭配 / 语义网络
 * L3 深挖  词源 / 辨析 / 语料风格
 */

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

/**
 * 义项自己的记忆锚，缺省回退到词条级。
 *
 * 多义词共用一个词条级画面时，学习者查「比赛」义项看到的是「相配」的画面。
 * 写了 `senses[].memory` 就用它，没写保持旧行为——旧数据不必迁移。
 */
export function anchorOf(entry, sense) {
  if (isStr(sense?.memory?.core_image)) return sense.memory;
  return {
    core_image: isStr(entry?.memory?.core_image) ? entry.memory.core_image : null,
    mnemonic: entry?.memory?.mnemonic,
  };
}

/** L1：首屏。返回的行数即「信息块」的可见载体，便于校验认知负荷。 */
export function renderL1(entry) {
  const s = entry.senses?.[0];
  const lines = [];
  lines.push(`## ${entry.headword}`);
  lines.push(
    `**${entry.phonetics?.brE ?? ''}** 英 · **${entry.phonetics?.amE ?? ''}** 美` +
      (entry.frequency ? `  ·  ${entry.frequency.cefr}` : ''),
  );
  if (s) {
    lines.push(`${s.pos} ${s.definition_zh}`);
    if (s.examples?.[0]) lines.push(`> ${s.examples[0].en}\n> ${s.examples[0].zh}`);
    if (s.chunks?.[0]) lines.push(`搭配：\`${s.chunks[0]}\``);
  }
  const anchor = anchorOf(entry, s);
  if (anchor.core_image) lines.push(`画面：${anchor.core_image}`);
  return lines.join('\n\n');
}

/** L2：义项表 + 语义网络 */
export function renderL2(entry) {
  const out = [];
  out.push('### 义项');

  for (const s of entry.senses ?? []) {
    const reg = (s.register ?? []).join('/');
    const gram = [s.grammar?.transitivity, s.grammar?.countability].filter(Boolean).join(' · ');
    const head = `**${s.id}** ${s.pos}${reg ? ` 〔${reg}〕` : ''}${gram ? ` ${gram}` : ''}`;
    out.push(head);
    out.push(`- 英：${s.definition_en}`);
    out.push(`- 中：${s.definition_zh}`);
    const senseAnchor = anchorOf(entry, s);
    if (isStr(s?.memory?.core_image)) {
      // 只标义项自己的画面：词条级画面已在 L1 出现过，这里重复一遍没有信息量
      out.push(`- 画面：${senseAnchor.core_image}`);
    }
    if (s.translation_type) out.push(`- 对译：${s.translation_type}${s.note ? `（${s.note}）` : ''}`);
    for (const ex of s.examples ?? []) {
      out.push(`- 例：${ex.en}${ex.context ? ` 〔${ex.context}〕` : ''}  \n  ${ex.zh}`);
    }
    if (s.chunks?.length) out.push(`- 搭配：${s.chunks.map((c) => `\`${c}\``).join('、')}`);
    out.push('');
  }

  const n = entry.memory?.network;
  if (n) {
    const rows = [
      ['近义', n.synonyms],
      ['反义', n.antonyms],
      ['下义', n.hyponyms],
      ['派生', n.derivatives],
    ].filter(([, v]) => Array.isArray(v) && v.length > 0);

    if (rows.length) {
      out.push('### 语义网络');
      out.push('| 关系 | 词 |');
      out.push('|---|---|');
      for (const [k, v] of rows) out.push(`| ${k} | ${v.map(esc).join('、')} |`);
      if (n.root_affix) out.push(`| 词根/缀 | ${esc(n.root_affix)} |`);
      out.push('');
    }
  }

  return out.join('\n').replace(/\n+$/, '') + '\n';
}

/** L3：记忆深挖 */
export function renderL3(entry) {
  const out = [];
  const m = entry.memory;
  if (!m) return '';

  out.push('### 记忆深挖');
  if (m.mnemonic) {
    out.push(`**锚点**（${m.mnemonic.strategy}·可靠度${m.mnemonic.reliability}）：${m.mnemonic.text}`);
  }

  const contrast = m.contrast ?? [];
  if (contrast.length) {
    out.push('');
    out.push('**辨析**');
    out.push('| 易混词 | 区别 | 中国学习者误用 |');
    out.push('|---|---|---|');
    for (const c of contrast) {
      out.push(`| ${esc(c.with)} | ${esc(c.distinction)} | ${esc(c.l1_interference ?? '—')} |`);
    }
  }

  if (m.difficulty) {
    out.push('');
    const d = m.difficulty;
    out.push(
      `**难度** 频次 ${d.frequency} · 具体度 ${d.concreteness} · 拼写 ${d.spelling} · ` +
        `透明性 ${d.semantic_transparency} · 干扰 ${d.interference} · 多义 ${d.polysemy}`,
    );
  }
  if (m.srs_seed) {
    out.push(
      `**初始调度** S₀=${m.srs_seed.initial_stability}d · D₀=${m.srs_seed.initial_difficulty}` +
        (m.srs_seed.derivation ? `（${m.srs_seed.derivation}）` : ''),
    );
  }

  const src = entry.meta?.sources ?? [];
  const uncertain = entry.meta?.uncertain_fields ?? [];
  if (src.length || uncertain.length) {
    out.push('');
    if (src.length) out.push(`来源：${src.join('、')}`);
    if (uncertain.length) out.push(`待核：${uncertain.join('、')}`);
  }

  return out.join('\n');
}

/** 完整卡片：三层，供阅读；交互式界面可按层折叠 */
export function renderCard(entry) {
  return [renderL1(entry), renderL2(entry), renderL3(entry)]
    .filter(Boolean)
    .map((layer) => layer.replace(/\n+$/, ''))
    .join('\n\n---\n\n');
}
