# DicPlus · 记忆导向的英汉双语词典

一部「查得准 + 记得住」的英汉词典工程骨架。它不是一堆 prompt，而是把每条记忆原理
落成 **字段 / 规则 / 拒绝条件 / 测试** 的最小可运行系统。

## 目录

```
prompts/                     提示词（主 + 4 个可插拔子提示词）
  00_master_system.md        角色、编纂规范、记忆模型、自检、边界
  10_entry_generator.md      词条生成器（先义项、后记忆字段）
  20_memory_cards.md         记忆卡/出题器（干扰项必须是语义近邻）
  30_synonym_contrast.md     近义辨析矩阵 + 中文负迁移
  40_bilingual_reviewer.md   批判式审校（12 类缺陷）
src/
  fsrs.js                    FSRS 调度核心（纯函数）
  validate.js                结构校验 + 词典学/记忆学质量规则
  queue.js                   到期筛选 + 交错排序
  render.js                  三层折叠渲染（L1 首屏 ≤7 信息块）
  deck.js                    词条/卡片本地存储
  generate.js                提示词装配 + JSON 抽取（不绑定模型）
  anki/
    apkg.js                  .apkg 生成（SQLite + 牌组/模型/卡片）
    zip.js                   ZIP 读写 + CRC32
  cli.js                     命令行
schema/entry.schema.json     词条 JSON Schema（字段顺序即呈现顺序）
examples/
  bargain.entry.json         黄金样例词条（完整通过校验）
  bargain.cards.json         对应记忆卡
docs/acceptance.md           验收标准（抽词集、rubric、一票否决）
docs/anki-export.md          Anki 导出说明（字段、模板、去重、限制）
tools/verify_apkg.py         独立校验 .apkg（Python 标准库）
tests/                       87 个测试
```

## 快速开始

```bash
npm test                                       # 全部测试
node src/cli.js validate examples/bargain.entry.json
node src/cli.js show  examples/bargain.entry.json    # 三层折叠卡片
node src/cli.js plan  examples/bargain.entry.json --grades 3,3,3,1,3
node src/cli.js export examples/bargain.entry.json -o bargain.apkg --inspect
python tools/verify_apkg.py bargain.apkg             # 独立复核
node src/cli.js demo                                 # FSRS 间隔演示
```

## 记忆原理 → 实现映射

| 原理 | 落点 | 代码位置 |
|---|---|---|
| 间隔效应 | 间隔按 S 与目标保留率计算 | `fsrs.js: nextInterval` |
| 遗忘曲线 | R < 0.9 触发复习 | `fsrs.js: retrievability` |
| 合意困难 | 回忆越吃力，S 增益越大 | `fsrs.js: nextStability` |
| 测试效应 | 复习强制「先回忆后揭示」 | `prompts/20`, `cards[].conceal_until_answer` |
| 交错练习 | 同语义场连续 ≤2 | `queue.js: interleave` |
| 认知负荷 | L1 首屏 ≤7 信息块 | `validate.js`, `render.js` |
| 双重编码 | `core_image` 必填 | `validate.js` |
| 精细加工 | `mnemonic` 四级优先，谐音必标低可靠 | `validate.js` |
| 组块化 | 每义项 ≥2 条 `chunks` | `validate.js` |
| 母语负迁移 | `contrast[].l1_interference` | `validate.js` |
| 词条先验 | `srs_seed` 在首次复习时保留（不被丢弃） | `fsrs.js: firstStability/firstDifficulty` |

## 设计取舍（四处值得注意的地方）

1. **首次复习不丢弃 `srs_seed`。** 标准 FSRS 首评会用 `w[grade-1]` 覆盖初始稳定性，
   于是词条辛苦估出的 `difficulty` 白算。这里改为以先验为锚、按评分档同比例缩放：
   `S0'(g) = S0(g) × S_prior / S0(Good)`，`S_prior = S0(Good)` 时退化为标准 FSRS。
2. **难度先验同样保留。** 从先验 D 出发评级，避免「难词评 Good」被当成中等难度。
3. **校验区分 error / warning。** 结构性问题、循环释义、原型义错位 = 阻断入库；
   空泛例句、缺负迁移、种子偏离 = 提示。质量规则与 `prompts/` 一一对应，改提示词须同步改测试。
4. **Anki 卡片多一个 `ShowWord` 字段。** 主动回忆卡的词头就是答案，正面不能露。
   但若把 `FrontWord` 留空，排序字段 `sfld` 就与模型的 `sortf` 不一致，
   Anki 会按空值排序、重复导入也认不出同一张卡。所以词头始终存，
   由 `ShowWord` 决定模板是否渲染——见 `docs/anki-export.md`。

## 扩展方向

- 接 LLM：`src/generate.js` 已把 `prompts/*.md` 装配成 system + user 并附带 schema。
  你只需发请求 → `extractJson` → `validateEntry`，**校验器就是提示词的执行器**。
- 换模型不换规则：质量约束在代码里，不在模型里。
- Anki：已支持 `.apkg` 导出（`docs/anki-export.md`）。待补音频 `media` 与既有复习进度映射。
