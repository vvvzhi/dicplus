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
  fsrs.js                    FSRS 调度核心（学习步骤 + 复习调度，纯函数）
  schema.js                  极简 JSON Schema 校验器（结构唯一事实源）
  validate.js                结构校验（走 schema）+ 词典学/记忆学质量规则
  queue.js                   到期筛选 + 交错排序
  session.js                 学习会话：出题→作答→评分→更新状态（含题型解锁）
  stats.js                   学习统计：到期预测、保留率、顽固词（纯函数）
  coverage.js                题库覆盖度报告（义项 × 三题型，只报告不阻断）
  ui.js                      终端交互（先回忆后揭示）
  render.js                  三层折叠渲染（L1 首屏 ≤7 信息块）
  deck.js                    词条/题库/状态三层存储
  generate.js                提示词装配 + JSON 抽取（不绑定模型）
  anki/
    apkg.js                  .apkg 生成（SQLite + 牌组/模型/卡片）
    zip.js                   ZIP 读写 + CRC32
  cli.js                     命令行
schema/entry.schema.json     词条 JSON Schema（字段顺序即呈现顺序）
schema/cards.schema.json     题库 JSON Schema（三类题 + 干扰项）
examples/
  bargain.entry.json         黄金样例词条（完整通过校验）
  bargain.cards.json         对应记忆卡
docs/acceptance.md           验收标准（抽词集、rubric、一票否决、CI 门槛）
docs/anki-export.md          Anki 导出说明（字段、模板、去重、限制）
docs/cards.md                题库说明（结构、校验规则、干扰项做法）
docs/study.md                学习会话说明（目录、交互、学习步骤、解锁门槛、统计）
.github/workflows/ci.yml     CI：测试 + 校验 + 抽检覆盖率
tools/verify_apkg.py         独立校验 .apkg（Python 标准库）
tools/sample.js              抽检：维度覆盖率 + 一票否决（--list 换词表）
tools/sample50.json          验收集词表（50 词 / 10 维度）
tools/batch2.json            扩展集词表（12 词 / 3 维度：方向、言说、让步）
tools/batch3.json            扩展集词表（12 词 / 3 维度：数量、程度、时体）
tools/batch4.json            扩展集词表（12 词 / 3 维度：情态、推测、条件）
tools/batch5.json            扩展集词表（12 词 / 3 维度：转折递进、因果推论、话语标记）
tools/batch6.json            扩展集词表（9 词 / 3 维度：穿越与路径、位置与范围、方向与端点）
tools/batch7.json            扩展集词表（9 词 / 2 维度：补语时间线、过去习惯）
tools/batch8.json            扩展集词表（9 词 / 3 维度：逐一与整体、两者与多者、极性与量）
tools/batch9.json            扩展集词表（9 词 / 3 维度：因果与来源、组成与包含、依赖与坚持）
tools/batch10.json           扩展集词表（9 词 / 3 维度：边界与时长、段内与贯穿、顺序与即时）
tools/batch11.json           扩展集词表（9 词 / 3 维度：强度与搭配、接近与差一点、焦点与位置）
tools/batch12.json           扩展集词表（9 词 / 3 维度：建议与消息、装备与证据、集体成员）
tools/batch13.json           扩展集词表（9 词 / 3 维度：并列与转折、因果与承接、时间与比较）
tools/batch14.json           扩展集词表（9 词 / 4 维度：地点基点、方向与两端、伴随与有无、相似与排除）
tools/batch15.json           扩展集词表（9 词 / 4 维度：放弃与坚持、产出与出现、建立与承受、成长与查找）
tools/batch16.json           扩展集词表（9 词 / 4 维度：数量表达、看与找、说话与传达、程度与推测）
tools/batch17.json           扩展集词表（9 词 / 4 维度：状态与结果、方式与研究、因果与影响、规则与走向）
tools/batch18.json           扩展集词表（9 词 / 4 维度：范围与容纳、方式与模式、情感与传达、社会与制度）
tools/batch19.json           扩展集词表（9 词 / 4 维度：形态与词性、空间与陈设、认知与论证、责任与归属）
tools/batch20.json           扩展集词表（9 词 / 3 维度：空间与通道、认知与证据、语法与搭配）
tools/batch21.json           扩展集词表（9 词 / 3 维度：证据与责任名词、词形与词性、让步与条件功能词）
tools/batch22.json           扩展集词表（9 词 / 3 维度：责任与证明、词形与词性、身心状态）
tools/batch23.json           扩展集词表（9 词 / 3 维度：证据链与因果、词形与搭配、情绪与关系）
tools/batch24.json           扩展集词表（9 词 / 3 维度：结果与追加、取舍与举例、条件与比拟）
tools/batch25.json           扩展集词表（9 词 / 3 维度：优势与原因、言说与要求、时间与并列副词）
tools/batch26.json           扩展集词表（9 词 / 3 维度：时间参照、确定与可能、能力与价值）
tools/batch27.json           扩展集词表（9 词 / 3 维度：空间与位置、程度与限定、认知与传达）
tools/batch28.json           扩展集词表（9 词 / 3 维度：频率与概括、言语与关系、行为与应对）
tools/batch29.json           扩展集词表（9 词 / 3 维度：性格与目标、物品与凭证、表达与感受）
tools/batch30.json           扩展集词表（9 词 / 3 维度：到达与取得、借还与金融、偏好与情绪）
tools/batch31.json           扩展集词表（9 词 / 3 维度：知识与判断、转述与假装、坚持与推迟）
tools/batch32.json           扩展集词表（9 词 / 3 维度：花费与收入、感知与理解、评价与性格）
tools/batch33.json           扩展集词表（9 词 / 3 维度：约束与边界、数据与凭据、看法与效能）
tools/batch34.json           扩展集词表（9 词 / 3 维度：动作与方向、变化与状态、言语与态度）
tools/batch35.json           扩展集词表（9 词 / 3 维度：方法与实施、对抗与让步、持续与惯力）
tools/batch36.json           扩展集词表（9 词 / 3 维度：阻止与执行、协商与传播、器物与空间）
tools/batch37.json           扩展集词表（9 词 / 3 维度：篇章与模型、主张与陈述、倾向与个性）
tools/batch38.json           扩展集词表（9 词 / 3 维度：探究与意图、构成与互补、价值与立场）
tools/batch39.json           扩展集词表（9 词 / 3 维度：显隐与保有、破坏与抓取、影响与器物）
tools/batch40.json           扩展集词表（9 词 / 3 维度：停与放、减与分、私与独）
tools/batch41.json           扩展集词表（9 词 / 3 维度：损伤与强度、整体与人员、可能与依据）
tools/batch42.json           扩展集词表（9 词 / 3 维度：行李与器物、处理与举例、制度与关系）
tools/batch43.json           扩展集词表（9 词 / 3 维度：语气层级、依赖与因果、制度词汇）
tools/batch44.json           扩展集词表（9 词 / 3 维度：拼写与书写、短语边界、语篇与语用）
tools/batch45.json           扩展集词表（9 词 / 3 维度：运动与竞速、词性转换、认知与相遇）
tools/batch46.json           扩展集词表（9 词 / 3 维度：接受与获得、听说与学习、适合与速度）
tools/batch47.json           扩展集词表（9 词 / 3 维度：认知与了解、交往与制度、搭配边界）
tools/batch48.json           扩展集词表（9 词 / 3 维度：相配与竞赛、速度与动作、承认与判断）
tools/batch49.json           扩展集词表（9 词 / 3 维度：否定、边界与条件、关联与判读、推力与动作）
tests/                       单元测试（Node 内置 runner，零依赖）
```

## 快速开始

```bash
npm test                                       # 全部测试
npm run validate                               # 词条 + 题库：0 error
npm run sample -- --min-coverage 100           # 验收集 50 词：覆盖率 100% + 0 否决
node tools/sample.js --list tools/batch2.json --min-coverage 100   # 扩展集 12 词
node tools/sample.js --list tools/batch3.json --min-coverage 100   # 第三批 12 词
node tools/sample.js --list tools/batch4.json --min-coverage 100   # 第四批 12 词
node tools/sample.js --list tools/batch5.json --min-coverage 100   # 第五批 12 词
node tools/sample.js --list tools/batch6.json --min-coverage 100   # 第六批 9 词
node tools/sample.js --list tools/batch7.json --min-coverage 100   # 第七批 9 词
node tools/sample.js --list tools/batch8.json --min-coverage 100   # 第八批 9 词
node tools/sample.js --list tools/batch9.json --min-coverage 100   # 第九批 9 词
node tools/sample.js --list tools/batch10.json --min-coverage 100  # 第十批 9 词
node tools/sample.js --list tools/batch11.json --min-coverage 100  # 第十一批 9 词
node tools/sample.js --list tools/batch12.json --min-coverage 100  # 第十二批 9 词
node tools/sample.js --list tools/batch13.json --min-coverage 100  # 第十三批 9 词
node tools/sample.js --list tools/batch14.json --min-coverage 100  # 第十四批 9 词
node tools/sample.js --list tools/batch15.json --min-coverage 100  # 第十五批 9 词
node tools/sample.js --list tools/batch16.json --min-coverage 100  # 第十六批 9 词
node tools/sample.js --list tools/batch17.json --min-coverage 100  # 第十七批 9 词
node tools/sample.js --list tools/batch18.json --min-coverage 100  # 第十八批 9 词
node tools/sample.js --list tools/batch19.json --min-coverage 100  # 第十九批 9 词
node tools/sample.js --list tools/batch20.json --min-coverage 100  # 第二十批 9 词
node tools/sample.js --list tools/batch21.json --min-coverage 100  # 第二十一批 9 词
node tools/sample.js --list tools/batch22.json --min-coverage 100  # 第二十二批 9 词
node tools/sample.js --list tools/batch23.json --min-coverage 100  # 第二十三批 9 词
node tools/sample.js --list tools/batch24.json --min-coverage 100  # 第二十四批 9 词
node tools/sample.js --list tools/batch25.json --min-coverage 100  # 第二十五批 9 词
node tools/sample.js --list tools/batch26.json --min-coverage 100  # 第二十六批 9 词
node tools/sample.js --list tools/batch27.json --min-coverage 100  # 第二十七批 9 词
node tools/sample.js --list tools/batch28.json --min-coverage 100  # 第二十八批 9 词
node tools/sample.js --list tools/batch29.json --min-coverage 100  # 第二十九批 9 词
node tools/sample.js --list tools/batch30.json --min-coverage 100  # 第三十批 9 词
node tools/sample.js --list tools/batch31.json --min-coverage 100  # 第三十一批 9 词
node tools/sample.js --list tools/batch32.json --min-coverage 100  # 第三十二批 9 词
node tools/sample.js --list tools/batch33.json --min-coverage 100  # 第三十三批 9 词
node tools/sample.js --list tools/batch34.json --min-coverage 100  # 第三十四批 9 词
node tools/sample.js --list tools/batch35.json --min-coverage 100  # 第三十五批 9 词
node tools/sample.js --list tools/batch36.json --min-coverage 100  # 第三十六批 9 词
node tools/sample.js --list tools/batch37.json --min-coverage 100  # 第三十七批 9 词
node tools/sample.js --list tools/batch38.json --min-coverage 100  # 第三十八批 9 词
node tools/sample.js --list tools/batch39.json --min-coverage 100  # 第三十九批 9 词
node tools/sample.js --list tools/batch40.json --min-coverage 100  # 第四十批 9 词
node tools/sample.js --list tools/batch41.json --min-coverage 100  # 第四十一批 9 词
node tools/sample.js --list tools/batch42.json --min-coverage 100  # 第四十二批 9 词
node tools/sample.js --list tools/batch43.json --min-coverage 100  # 第四十三批 9 词
node tools/sample.js --list tools/batch44.json --min-coverage 100  # 第四十四批 9 词
node tools/sample.js --list tools/batch45.json --min-coverage 100  # 第四十五批 9 词
node tools/sample.js --list tools/batch46.json --min-coverage 100  # 第四十六批 9 词
node tools/sample.js --list tools/batch47.json --min-coverage 100  # 第四十七批 9 词
node tools/sample.js --list tools/batch48.json --min-coverage 100  # 第四十八批 9 词
node tools/sample.js --list tools/batch49.json --min-coverage 100  # 第四十九批 9 词
node src/cli.js study --all-new --dry-run      # 今日队列，不设新卡上限
node src/cli.js show  examples/bargain.entry.json    # 三层折叠卡片
node src/cli.js plan  examples/bargain.entry.json --grades 3,3,3,1,3
node src/cli.js study --dry-run                       # 今日队列（不交互）
node src/cli.js study                                 # 正式学习（先回忆后揭示）
node src/cli.js stats                                 # 到期预测 + 保留率 + 顽固词
node src/cli.js export examples/bargain.entry.json -o bargain.apkg --inspect
python tools/verify_apkg.py bargain.apkg             # 独立复核
node src/cli.js demo                                 # FSRS 间隔演示
```

CI（`.github/workflows/ci.yml`）在 push 与 PR 上跑同样五十一条：`npm test`、
`npm run validate`、验收集抽检、batch2 抽检、batch3 抽检、batch4 抽检、batch5 抽检、
batch6 抽检、batch7 抽检、batch8 抽检、batch9 抽检、batch10 抽检、batch11 抽检、batch12 抽检、batch13 抽检、batch14 抽检、batch15 抽检、batch16 抽检、batch17 抽检、batch18 抽检、batch19 抽检、batch20 抽检、batch21 抽检、batch22 抽检、batch23 抽检、batch24 抽检、batch25 抽检、batch26 抽检、batch27 抽检、batch28 抽检、batch29 抽检、batch30 抽检、batch31 抽检、batch32 抽检、batch33 抽检、batch34 抽检、batch35 抽检、batch36 抽检、batch37 抽检、batch38 抽检、batch39 抽检、batch40 抽检、batch41 抽检、batch42 抽检、batch43 抽检、batch44 抽检、batch45 抽检、batch46 抽检、batch47 抽检、batch48 抽检、batch49 抽检。每份词表各自卡 100%——第一份
写满后门槛就不会再失败了，扩词必须新增词表，让「还没写完」继续能被 CI 挡住。

## 记忆原理 → 实现映射

| 原理 | 落点 | 代码位置 |
|---|---|---|
| 间隔效应 | 学习步骤 → 天级间隔两段 | `fsrs.js: advanceLearning / nextInterval` |
| 遗忘曲线 | R < 0.9 触发复习 | `fsrs.js: retrievability` |
| 合意困难 | 回忆越吃力，S 增益越大 | `fsrs.js: nextStability` |
| 测试效应 | 复习强制「先回忆后揭示」 | `ui.js: askCard`, `cards.schema.json` |
| 交错练习 | 同语义场连续 ≤2（`semantic_field` 必填） | `queue.js: interleave / fieldKey` |
| 认知负荷 | L1 首屏 ≤7 信息块 | `validate.js`, `render.js` |
| 生成效应 | `production` 需 recall 毕业且 S ≥ 1d | `session.js: isUnlocked` |
| 双重编码 | `core_image` 必填 | `validate.js` |
| 精细加工 | `mnemonic` 四级优先，谐音必标低可靠 | `validate.js` |
| 组块化 | 每义项 ≥2 条 `chunks` | `validate.js` |
| 母语负迁移 | `contrast[].l1_interference` | `validate.js` |
| 词条先验 | `srs_seed` 作毕业时的 S 锚 | `fsrs.js: firstStability` |
| 提取强度 | 保留率只用「毕业后」的作答计算 | `stats.js: isRetrievalAttempt` |
| 遗忘诊断 | `lapses ≥ 4` 进顽固名单，回指记忆策略 | `stats.js: collectLeeches` |

## 设计取舍（六十二处值得注意的地方）

1. **schema 是结构的唯一事实源。** `src/schema.js` 是一个百余行的 JSON Schema 子集校验器，
   而 `validate.js` 不再手写结构判断。之前两边各写一份，结果 `queue.js` 已经在读
   `semantic_field`，schema 却用 `additionalProperties: false` 把它挡在门外——
   交错练习一直静默退化成「按首字母分组」。现在这类漂移会在测试里直接暴露。

2. **学习阶段与复习阶段分开。** 新词先走分钟级步骤（默认 10 分钟），此段不改动 S/D；
   毕业时才用 `srs_seed` 作锚初始化稳定性。若一开始就给天级间隔，首日遗忘率会明显上升。
3. **成熟卡遗忘回到重学。** 答 `Again` 不是给几天后的间隔，而是回到学习步骤，
   与 Anki 的 relearning 一致。
4. **难度先验保留。** 毕业时从先验 D 出发评级，避免「难词评 Good」被当成中等难度。
5. **题型解锁在入队前，不在渲染时。** `production` 要等同义项 `recall` 毕业且 S ≥ 1d。
   若只在渲染时隐藏，未解锁的卡仍会占掉 `--max-new` 名额，把该学的新卡挤进 backlog。
   见 `docs/study.md`。
6. **校验区分 error / warning。** 结构性问题、循环释义、原型义错位 = 阻断入库；
   空泛例句、缺负迁移、种子偏离 = 提示。质量规则与 `prompts/` 一一对应，改提示词须同步改测试。
7. **Anki 拆成三个模型，而不是一个带开关的模型。** 题面差异是结构差异，
   不是内容差异：主动回忆的正面永远没有词头，搭配填空永远有。用 `ShowWord`
   字段做开关，等于让数据承担模板的职责。拆开后 `FrontWord` 仍然始终存词头——
   `sfld`/`csum` 依赖它排序与查重，只是模板不渲染。另见 `docs/anki-export.md`。
8. **复习历史单独一层，只追加不重写。** 状态回答「现在是什么水平」，历史回答
   「怎么走到这一步」。`study` 每作答一次写一行 `data/history/*.jsonl`，导出时逐行
   翻成 Anki 的 `revlog`，所以两边看到的是同一条复习曲线，不是只剩最后一点。
   混进状态文件不行：状态要反复重写，而既成事实不该被覆盖。
9. **`lapses` 要被消费，否则等于没记。** FSRS 算了遗忘次数，但调度上「多刷几遍」
   从来不是解法。`stats` 把它读成**内容问题的信号**：忘到第 4 次就进顽固名单，
   并列出这个词当前的 `mnemonic` 策略与可靠性——谐音类最常失效。
   调度层发现问题，内容层修，这才让「记忆原理落成规则」闭环。
10. **覆盖率门槛要能失败，否则等于没有。** 50 词验收集写满之后，`--min-coverage 100`
    就永远通过——数据越加越多，检查却越来越松。所以扩词的正确做法是**新增一份词表**
    （`tools/batch2.json`），让这一批词在写完之前一直红着；CI 对每份词表分别卡 100%，
    测试再扫一遍 `tools/*.json` 确认词表里的词都真有文件。第二批刻意补前 50 词
    的空白：一个介词、连词都没有，而 `*despite of*`、`*although...but*`
    正是中文负迁移最集中的地方。
11. **虚词的「一个形式两个意思」必须写进 `note`，不能只写释义。** 第三批的 12 个词
    全是高频虚词，难点不在义项多少，而在同一串字母对应两套规则：`few` 与 `a few`
    差一个冠词、态度就相反；疑问句里的 `already` 是「竟然这么早」而不是错误；
    `quite` 在英式是「还行」、美式是「很好」，碰上 `impossible` 这类绝对形容词
    又变成「完全」。这些差异定不出 schema，也不该塞进 `definition_zh`，
    所以统一放在 `note` 里说清判据（能不能加 `very`、句子是肯定还是否定），
    并让 `contrast` 给出对应的中文负迁移句。数据侧另加了 12 条
    「数量—程度—时体」的交叉辨析，写这一批时才发现 `enough`/`quite`/`rather`
    之间必须两两回指，否则查哪个词看到的是两套说法。
12. **情态动词的「否定式反义」是最贵的负迁移，必须由题库正面考。** 第四批 12 个词
    全在语法层：中文用词汇（能/必须/应该/如果）表达的东西，英文用情态动词 + 时态
    承担，形态一变意思就反。`mustn't`（禁止）与 `don't have to`（不必）几乎是反义，
    `may`/`might`/`should`/`must` 在推测阶梯上各占一档，`if` 与 `in case` 的
    时间顺序相反（一个「发生了才做」，一个「怕发生先做」）。这些不能靠释义说清，
    所以词条里给 `note` 写判据，题库里给 `don't have to`、`mustn't`、
    `Unless stated otherwise` 各出一张填空，让错法在复习时被强制产出一次。
    12 条词条之间两两回指也补齐了，包括回指第二批的 `unless`——否则查 `unless`
    看不到 `in case`/`otherwise` 的说法。
13. **前四批都在处理句内问题，第五批才碰跨句。** 义项、方向、量、情态都有一个共同点：
    错在词上。而中文写英文时最外显的毛病在句子之间——中文一个「所以」既能连句也能
    引结论，英文按词性切开：`so` 是连词、`therefore` 是副词且必须分号。同一批里
    `however`/`moreover`/`nevertheless` 全是副词，`*However the plan is cheap, it takes months*`
    是最高频的硬错。更细的是槽位差：`therefore` 接完整句、`thus` 接分词、`hence` 接名词
    短语，三者不能互换。这批还第一次把**语用风险**写成规则：`obviously` 预设对方该同意，
    对上级或客户用会被读成「这你都不懂」，所以 `contrast` 里的错误句给的是改写后的
    `Clearly, the email may not have reached you`。
14. **缺卡不该做成 warning，否则 `0 warning` 这条门槛失去信息量。** 前两批里有 85 个
    义项没有搭配卡，若在 `validate` 里报 warning，一次就是 85 条，真正需要看的三两条
    会被淹没。所以缺口单独成 `coverage` 命令：能排序、能按题型过滤、能看出补齐进度，
    但不阻断任何流程。`validate` 管「已有的卡对不对」，`coverage` 管「该有的卡有没有」，
    两件事分开之后各自才有信号。
15. **补齐缺口先按「缺得最多」排，而不是按词表顺序。** `coverage` 的 `worstSenses`
    按缺失格数降序、同数按词头排序，所以第一批就能看出：六个多义动词
    （`break` `catch` `draw` `hold` `run` `set`）各 5 个义项，单是它们就占了 48 格。
    先把这六个补齐，覆盖率从 43% 到 57%，比按字母顺序补十个小词有用得多。
    补的时候顺手修了一处真实的数据错误：`break` 的 production 卡标着 `s1`，
    考的实际是 `break down`（`s2`）——`coverage` 只能告诉你「缺」，对不上的归类
    还得靠人读。
16. **三态卡里最容易被跳过的是「次要义项」，而它们恰恰是同形不同义。** 第二轮补的
    `deal` / `take` 与八个三义项词，缺口全在 s2、s3 上——首批写作时精力都给了原型义，
    次要义项只留了一张 recall。但次要义项才是「认识这个词却读错句子」的来源：
    `a great deal of` 的 deal 不是交易、`on the shelf` 的 shelf 不是搁板、
    `cash receipts` 的 receipt 不是小票。这类卡的干扰项不能选自同义项，必须选
    **原型义的那个词**，否则学生分不清「同一个词的另一个意思」和「另一个词」。
    所以 `furniture` 的 s3 卡里，干扰项就是单数的 `furniture`（室内家具义），
    `receipt` 的 s3 卡里干扰项是单数的 `receipt`（一张小票义）。
17. **缺口清零之后，门槛要从「recall 满覆盖」抬到「三态各满覆盖」。** 补到 219/219
    之前，`tests/coverage.test.js` 只断言 recall 100%，因为另外两态本来就是待补的，
    断言它们只会让测试长期红着，久了就没人看。清零后再保留这条弱门槛，等于给未来的
    自己留了个「加义项不加卡也能过」的口子：新写一个三义项词条、只补 recall，
    测试照样绿。所以门槛跟着数据状态走，一次性抬成
    `byType[t].have === byType[t].total` 加 `worstSenses(report)` 为空，
    不合格的提交会在 CI 里立刻失败。
18. **最后 78 格里的 60 格是「只差一张」，这类缺口最容易一直留着。** 三态里
    recall 是入口，写作时自然补齐；collocation 和 production 各自只有一种考法，
    缺了不影响「这个词能不能被复习到」，于是一直排在队尾。但它们承担的东西不一样：
    搭配卡负责「用对位置」（`put sb off sth` 的宾语顺序、`a little` 的 `a`），
    产出卡负责「自己造出来」（`effect a change` 而不是 `affect`）。缺这两类，
    学生只能认出词，不会用。所以收尾是按词扫一遍 `worstSenses`，
    每个词的每个义项补齐，而不是挑「看起来重要」的词补。
19. **介词不是「小词」，是中文母语者成本最高的一类。** 前五批 107 个词里没有一个真介词，
    因为它们不在「生词」的直觉里——学生觉得 `through` 认识、`across` 认识，但一写就
    全用成中文的「穿过」。第六批九词的分工全部落在**几何形状与边界**上：
    `through` 要进内部再出来、`across` 贴平面横过、`over` 腾空越过；`between` 要求
    对象能逐个指出来（所以四个各自独立的人也用 `between`）、`among` 是「混在一团里」；
    `in`/`on` 是照片、`into`/`onto` 是视频；`towards` 只给方向、`to` 通常意味着走到了。
    这类词还有一个特点：**选错只改画面、不改语法**，所以传统语法检查一个都抓不到，
    只能靠 `contrast[].l1_interference` 把中式句子显式写出来对比（`*walked in the room*`、
    `*between the crowd*`、`*turned onto a frog*`）。
    另外这批第一次把「同一词的不同义项对应不同对手词」写进题库：`over` 的 s2（覆盖）
    与 s3（数量）分别向 `on` 与 `more than` 辨析——一个词的两个义项常常对应两个完全
    不同的干扰源，`contrast` 只写一条就漏掉一半。
20. **补语是「同一个词」内部的第二个维度。** 前六批解决的都是「选哪个词」：在词与词
    之间画边界（`through` / `across` / `over`）。第七批换成另一类难点——词选对了，
    后面的形式选错，句子照样错，而且错得毫无语法痕迹：
    `stop smoking`（戒了）与 `stop to smoke`（停下来去抽）都是合法英语，意思正相反；
    `remember doing`（记得做过）与 `remember to do`（记得要做）只差一个形式，时间
    方向完全颠倒。中文没有这个形态标记，学生只能靠死记「哪些词接 to do」——而那
    恰恰是最不可靠的记忆方式。
    所以这批词条把判断法压成**一条可执行规则**：看动作发生在谓语之前还是之后，
    之前的用 doing、之后的用 to do。`forget` / `regret` / `try` / `mean` / `go on`
    全部由这一条推出，不需要五个特例。题库也照着这条规则造干扰项：错项不是随便
    换个动词，而是**同一个词的另一半形式**（`stop smoking` 的干扰项是 `to smoke`），
    逼学习者在两种形式之间判断，而不是在四个不同的词之间猜。
    另外 `be used to doing`（习惯于）/ `be used to do`（被用来）说明补语模式还能
    反过来当**辨义线索**：同一个 `used to`，后面接 doing 还是原形，决定它是哪个义项。
21. **限定词是「一个中文词对两个英文维度」。** 前七批的难点多在词与词之间，第八批的
    九个词则卡在中文的盲区上：中文「都」「一些」「没有」既不分数目、也不分极性，
    而英文的限定词必须同时交代这两件事。
    第一维是**数目**。`both` 只能两个（所以 `*all of my parents*` 是最常见的中式错），
    `all` 三个以上，`each` 两个也能用但强调逐个，`every` 强调整体无例外且不能接 `of`
    （`*every of the students*` 硬错，只能说 `every one of them`）。
    第二维是**极性**。`some` 站肯定，`any` 站否定疑问，而 `neither` / `none` /
    `either` 又各自绑定了「两个」或「三个以上」。这三条轴交叉之后，同一个中文句子
    可能对应四五个英文限定词，选错纯靠语感翻译几乎必错。
    所以这批不只是写释义，而是给每一组都配一条**判定顺序**：先数对象有几个
    （两个 / 三个以上），再看句子是肯定还是否定（some / any），最后看说话人要的是
    「逐个」还是「整体」（each / every）。三问走完，答案唯一。
    题库的设计也跟着变——干扰项不再取自同义项，而是**同一个判定链上的邻位**：
    `both` 的卡里放 `all`（数目错），`some` 的卡里放 `any`（极性错），
    `each of` 的卡里放 `each`（结构错）。学习者在错的时候，错的是一个能命名的那一步，
    而不是「感觉不太对」。
    顺带补上两处此前没考过的形态：`each of` 配单数谓语而 `all of` 配复数谓语
    （中文「都」看不出来），以及 `neither do I` 的否定倒装与 `not...either` 的等价关系。
22. **动词自带介词，介词也能改写意义。** 第八批结束时的整库有大量动词，但没有一个
    考过「这个动词该跟哪个介词」。中文的介词要么没有（「由三部分构成」「包括三项」
    都不带介词），要么一个「对/于/由」包办十几种关系；英文里介词是**动词的固定部分**，
    记错就是语法错，记混就是意思错：
    `consist of`（必须主动、必须带 of）／`comprise`（及物、绝不能带 of）／
    `be composed of`（必须被动）——三条公式的语态正好互补，学生把它们焊成
    `*comprises of*`、`*is consisted of*` 两个高频错。
    更狠的是**同一个动词换介词，方向翻转**：`result in`（导致）/ `result from`（源自）
    的主宾正好互换；`consist of`（由……组成）/ `consist in`（本质在于）一个报清单、
    一个说精髓；`insist on doing`（要求做）/ `insist that + 真实时态`（坚称事实）
    同一个 insist 后面一个是虚拟语气、一个是陈述语气。中文「坚持」两个字完全看不出
    这个分岔，靠翻译永远选不对。
    所以这批每一条 `contrast` 都不写「A 比 B 更正式」这种程度差别，只写**方向与结构**：
    谁接谁、谁带 of、谁用被动、后面接 doing 还是陈述句。题库的干扰项也照着这一条造——
    `result in` 的卡里放 `result from`，`comprise` 的卡里放 `comprises of`，
    `insist on` 的卡里放 `insist to`。错的时候错的是一整条结构，不是一个词的语感。
    另有一条只管形状不管意思的坑：`arise` 是 `rise` 的亲戚，所以同样**不及物、无被动**，
    「提出问题」得换 `raise`——`arise / rise / raise` 三个词共用一套词根，
    语态却分成两组，这是本批唯一需要背形式的点。
23. **时间不是一条线，是三种不同的形状。** 前九批处理过时体副词（`already` / `yet`）、
    过去习惯（`used to` / `would`），但从没有一批系统考过「时间介词本身」——
    而整库里当时已有十个词条在 `contrast` 里引用 `until` / `by` / `during` /
    `throughout` / `before` / `as soon as`，这些词却一个都没有建档，引用全成了单向。
    第十批补齐的正是这一块，它把时间切成三种形状：
    第一是**点与线**。中文一个「到」既表持续（「等到九点」）也表截止（「九点前交」），
    英文分成 `until`（一条线，必须配延续动词）与 `by`（一个点，死线，不要求持续）。
    写成 `*finish it until Friday*` 的根因就是没分清形状，因为 finish 是瞬间动作，
    撑不起一条线。
    第二是**段内与贯穿**。`during` 只保证「在那段时间里发生过某事」，可以只是其中一小会儿；
    `throughout` 是「自始至终、一个角落都不漏」。`it rained twice during the night`
    （两次）与 `it rained throughout the night`（一整夜）在中文里都能说成「夜里下雨」，
    英文却必须交代覆盖程度。空间上也一样：`across` 是横跨的一条路径，
    `throughout` 是铺满的每个部分。
    第三是**顺序与即时**。`before` / `after` 只排先后，中间可以隔很久；
    `as soon as` 额外加一层「就在那一刻、不耽搁」。这一组还带一条时态硬规则：
    时间状语从句用一般现在时表将来（`I'll call you as soon as I **get** it`），
    `before` / `after` / `until` / `as soon as` 四个词共用这一条，
    而中文「等我拿到」没有任何标记，所以 `*as soon as I will get*` 是最高频的一处时态错。
    另外两处纯靠形状而非意义的坑：`during` 是介词、后面只能接名词，`while` 是连词、
    后面必须接句子，写成 `*during I was out*` 是把两者的优点都丢了；
    `before` 的参照点可以任意移动（`two years before` 以过去某刻为界），
    `ago` 只以现在为参照且必须跟在时长后面——转述时用错，时间轴就整体偏移。

24. **强度的差别在词位，不在词义。** 前十批处理过数量（`few` / `little` / `much` / `many`）、
    也处理过 `quite` / `rather` / `enough` / `too` 这一层「够不够、过不过」，
    但真正管「多强」和「焦点落在谁身上」的副词一整层是空的——
    而整库当时已有十一个词条在 `contrast` 里引用 `very` / `really` / `fairly` /
    `still` / `just` / `almost`，其中 `very` 被引用了四次，全都没建档。
    第十一批补的就是这一块，它的第一条结论是：**中文把强度塞进语调，英文把它塞进词位**。
    `very` 只能修饰形容词与副词，`really` 才能修饰动词——
    中文「我很喜欢」的「很」直接挂在动词前，于是 `*I very like it*` 成了最高频的一处错。
    同理 `very` 不能修饰比较级（`*very better*`），比较级前用 `much` / `far` / `even`；
    反过来修饰动词时，`very` 要挪到句尾变成 `very much`。这三条是同一条规则的三张脸：
    `very` 的位置由它修饰的成分决定，不是由「程度高」决定。
    第二条是**接近的两种方向**。`almost` / `nearly` 朝上（快到），`hardly` 朝下（几乎不到），
    中文「差不多」与「几乎不」差一个「不」字，英文差一整个极性。
    `hardly` 自带否定，所以不能再配 `not`（`*can't hardly hear*` 是双重否定）；
    它后面的 `any` / `ever` / `anything` 也跟着用否定那一套。
    边界上还有两条只属于一边的：`almost` 能修饰 `no` / `none` / `nothing`（`almost no one`），
    `nearly` 不能；反过来 `not nearly` 是 `nearly` 独有的「远不够」，`almost` 没有这个说法。
    第三条是**焦点的位置就是意思**。`only` 管的是紧跟在它后面的那个成分：
    `I only met her`（只见了一面）与 `I met only her`（只见了她一个人）不是一回事；
    中文「只」固定放在动词前，学习者几乎不会挪它，而这恰恰是考点。
    `only` 与 `even` 方向相反：一个把范围往里缩（只有这些），一个往外扩（连这个都不例外）。
    `still` 一个人兼三职——「到此刻仍然」（肯定句）、「尽管如此」（句首）、「静止的」（形容词），
    中文分别说成「还」「不过」「不动」，三个词在英文里是同一个词，只能靠位置分。

25. **不可数不是「不能数」，是「不按个算」。** 前十一批处理过数量限定词（`few` / `little` /
    `many` / `much`），也处理过 `furniture` / `luggage` 这两个不可数名词，
    但那都是零散的两三个点。第十二批把这一整层补齐，第一条结论是：
    **加 -s 不是拼写错误，是把「一整套」当成了「一个个」。**
    `advice` / `information` / `news` / `equipment` / `evidence` / `research` 都表示一个集合，
    所以既不数个数（`*three equipments*`），也不配复数谓语（`The news is`，不是 `*The news are*`）。
    要数就换量词：a piece of / an item of / a bit of。这不是什么例外，而是量词的位置换了人。
    第二条是**形式骗人**。`news` 以 -s 结尾却是单数不可数，`people` 不以 -s 结尾却是复数——
    两个词的「长相」与「数」正好相反，靠词形判断必然翻车。`people` 已经是 person 的复数，
    再加 -s 的 `peoples` 是另一个义项「民族」；`news` 看上去像复数，其实 a news 都不成立。
    这一类只能整词记，不能按规则推。
    第三条是**集体名词的谓语分歧**。`staff` 英式可配复数、美式多配单数（The staff are / is），
    同一句话跨过大西洋就换了动词；而 `police` 没有分歧，一律配复数（The police are）。
    两者还共享同一条禁令：都不能指单个人。`*a staff`、`*a police` 都不成立，
    要说 a member of staff、a police officer。中文「员工」「警察」都是可数个体名词，
    所以「一名员工」「一个警察」会直接迁成 `*a staff` 与 `*a police`。
    这三条合起来说明一件事：**英语的数不是「几个」的问题，而是「按什么单位算」的问题**——
    单位可以是件（piece）、班（staff）、队（police），一旦定了单位，-s 与谓语就都跟着它走。

26. **最基础的词最容易被跳过** 第十三批做的是整库最后一块地基：`and` / `but` / `or` /
    `because` / `so` / `then` / `when` / `as` / `than`。之前的十二批一直绕开它们，
    但整库已有 12 个词条在 `contrast` 里引用 `but` / `so` / `because` / `when`，
    一个都没建档——辨析里写着「对比 but」，被比的那个词却查不到，这是最讽刺的一处缺口。
    第一条结论是**中文的连词成对出现，英文的连词只能留一个**。
    「虽然……但是……」「因为……所以……」在中文里是一套锁配一套钥匙，缺一个就顺不下来；
    英文里 `Although ..., but ...`、`Because ..., so ...` 都是硬错。这不是语体问题，是语法问题，
    而且几乎每一个学习者都在这一处翻过车。
    第二条是**中文的「和」比英文的 and 窄得多**。中文「和」只能连名词短语，
    「他打开门和走了进去」是病句；英文的 `and` 能连名词、形容词、短语、整个分句，
    该用的时候必须用，否则就成了逗号粘连。学习者两种错都犯——该加的地方漏掉，不该加的地方堆砌。
    第三条是**否定句里并列要换 or**。`I don't like tea or coffee`，不是 `*and*`；
    中文两种都写「和」，这一处直译会改变句意（`*I don't like tea and coffee` 变成「不能同时喜欢」）。
    同时 `or` 还有第二个义项「否则」，方向与 `so` 正好相反——
    `Write it down, or you'll forget` 与 `It was late, so we left` 是两条反向的推理。
    第四条是**拼写只差一个字母的一对**：`then` 与 `than`。读音接近、只差 e 与 a，
    一个管时间一个管比较，是学习者写作里最高频的拼写错误。
    schema 管不了它，只能靠词条里写清楚「e 来自 time，a 来自 comparison」这样的钩子，
    再在题库里用填空与改错各考一次。
    第五条是**`as` 一个人兼四种对齐**：同一时刻（当……时）、同一原因（因为）、
    同一身份（作为）、同一程度（和……一样）。四种都源于「和参照物对齐」这一个动作，
    所以常被学习者当成四个不相干的词分别去背；而中文「随着」在英文里必须是 `as` 不能是 `with`，
    这又是中式英语写作里最显眼的一处。

27. **中文的「在」是一个词，英文的「在」是三级精度** 第十四批收的是一组介词：
    `in` / `on` / `at` / `to` / `from` / `with` / `without` / `like` / `except`。
    这批与第十三批是同一个病根的两面——上一批是「中文的连接词成对、英文只能留一个」，
    这一批是「中文的介词太笼统，英文必须按空间形态分」。
    第一条结论是**地点与时间是同一把尺子**：`in` 是「在一个范围里面」，`on` 是「贴在一条线或一个面上」，
    `at` 是「把地点压成一个点」。这三条同时管地点（in the box / on the table / at the door）
    和时间（in May / on Monday / at six）。学习者以为要背两套规则，其实只有一套：
    范围用 `in`、接触用 `on`、点状用 `at`。看穿了这一点，`*in Monday` 与 `*in the table`
    就变成同一个错误的两次出现。
    第二条是**中文的「和」在 and 与 with 之间必须二选一**。`and` 连两个并列成分、
    把两者都变主语（My sister and I went out）；`with` 只表伴随、不改变主语
    （I went out with my sister）。中文「我和姐姐」在两种句子里长得一样，
    英文却由「谁是主语」决定用哪个，`*I with my sister went out` 就是这么来的。
    第三条是**方向必须成对**：`to` 标终点、`from` 标起点，单独用一个不难，
    难的是 `from A to B` 的版式与 home 前不加 `to`。同一层里 `towards` 只表方向不表到达，
    中文「向」与「到」不分的习惯会让人把 `walked towards the door` 写成 `walked to the door`——
    句意从「朝门口走」变成「走到了门口」，写作里这一处直接改分数。
    第四条是**「除了」的加减方向**：`except` 是减法（把它拿掉，其余都算），
    `besides` 是加法（除了它还有）。中文一个字管两个方向，所以判定靠语义而不是靠词典：
    先问「这一项算不算」。
    第五条是**最基础的词最难写好释义**。`to` / `in` / `on` 这种词，任何一本词典的释义里都会
    出现被释词本身（`in`: inside a container；`to`: towards），而本项目的循环释义检查会把
    释义中出现词头判为 warning。写这批词条时三次撞上这条线，最后都换成
    「used before / used to show」这类不重复词头的句式——这本身就是一条经验：
    **功能词的释义要描述它在句子里的位置与作用，而不是用同义词去替换它**。

28. **小品词才是短语动词真正的语法** 第十五批补的是整库最后一层缺口——短语动词：
    `give up` / `carry on` / `bring out` / `come across` / `set up` / `put up with` /
    `grow up` / `look up` / `be used to`。九个词全部已有词条在 `contrast` 里指向它们，
    却一个都没建档——辨析里写着「对比 give up」「对比 look up」，被比的短语本身查不到。
    第一条结论是**同一个动词换一个小品词就是另一个词**。`carry on`（接着做）与
    `carry out`（做完）、`bring out`（拿出来发布）与 `bring up`（提话题）、
    `look up`（查已知答案）与 `look into`（查未解疑点）、`grow up`（自己长大）与
    `bring up`（把孩子养大）——动词一样，介词/副词一换，方向、对象、及物性全变。
    中文靠语境区分，英文把这些区分全部压缩进那个小品词里。
    第二条是**「忍」和「想出」只差两个词**：`put up with`（忍受）与 `come up with`
    （想出、凑出）词形相近，考试里成对出现。判断靠对象——讨厌的事用 put up with，
    点子或钱用 come up with。
    第三条是**介词后面接什么形式，比介词本身更重要**。`be used to doing`（习惯了）
    与 `be used to do`（被用来做）结构只差 -ing，`used to do`（过去常做）又只差一个 be。
    三组同形异义，靠「有没有 be + to 后面接原形还是 -ing」两道题就能全分开。
    第四条是**中文的一个「查」在英文里分三种**：look for（在找，没找到）、
    look up（查已有记录，查出结果）、come across（偶然碰到，事先没找）。
    三种都翻成「查/找」，但过程与结果完全不同。
    第五条是**题库侧的一个新约束**：当答案是单个小品词（`on` / `as` / `up`）时，
    `answerMentionsHeadword` 只认词头里的实词，会把答案判成「没出现词头」。
    这批有五张卡撞上这条线，最后都改成让答案带上完整短语（`give up on`、
    `come across as`、`be used to do`），而不是去改校验器——
    **答案里带出词头，卡片才真的属于这个词**。

29. **冠词和否定词是语法，不是修饰语** 第十六批按「缺得最多优先」补了九个
    高频基础词：`a little` / `a lot of` / `a few`（各被 3 处引用）、`look for`
    （3 处）、`look` / `speak` / `barely` / `just` / `perhaps`（各 2 处）。
    第一批结论来自数量表达：**一个 `a` 把否定翻成肯定**。`a little`（有一点）
    与 `little`（几乎没有）、`a few`（有几个）与 `few`（几乎没有）只差一个冠词，
    中文「一点水」要靠语气判断，英文把肯定/否定编进了冠词；而 `a little` 管不可数、
    `a few` 管可数，`a lot of` 则不分可数不可数通吃。第二个结论来自「看」：
    **中文一个动词在英文按「动作/结果/对象」劈开**。look 是不及物地把目光投过去
    （看画用 look at），see 是及物地看见结果，watch 是盯住会动的东西（看电视用 watch）；
    「找」又分 look for（在找，没找到）、look up（查记录）、look into（查疑点）、
    come across（偶然碰到）。第三个结论来自程度词：**否定可以藏在词里**。`barely`
    和 `hardly` 自带否定，不能再加 not；`almost` 是肯定的「几乎」，方向相反。
    `just` 则同时管「刚刚」和「仅仅」两条线——前者与 already（比预想早）对，
    后者与 barely（勉强够）对。`perhaps` / `maybe` / `probably` 排成把握程度递增的
    一条线，语体从正式到口语。这批卡按 `pos` 收紧后的 schema 写：
    词性必须是 `det.` / `v.` / `adv.` 这类带点缩写，写 `determiner` / `verb`
    直接 error；`frequency.band` 也没有 `top2000` 这一档。


30. **同形异义与近义词的差别在「地位」和「搭配」** 第十七批按缺得最多优先补了
    九个抽象名词与因果词：`broken`（3 处）、`find` / `investigate` / `approach`
    / `theory` / `cause` / `impact` / `principle` / `trend`（各 2 处）。
    第一条结论是**同一个来源词，词性一换就分家**：`broken` 是 break 的过去分词
    作形容词「坏了的」，可修饰名词；`broke` 只是过去式被借来当「没钱」，
    只能跟在 be/go 后。中文「坏了」和「没钱了」都跟「破」有关，英文不能混。
    第二条是**「查」按对象分三层**：investigate 正式追查已发生的事（案件、事故），
    research 系统研究未知领域，look into 是口语的「查一下」；investigate 是及物动词，
    不能写 *investigate into*（名词才是 investigation into）。
    第三条是**抽象名词有一条「分量阶梯」**：hypothesis（假说）→ theory（证据支持的
    解释体系）→ paradigm（整个共同体的共识）。中文「理论上」随口一猜只能说 in theory，
    不能说 a theory；团队改流程是 approach，说 paradigm shift 会被笑话。
    第四条是**因果有直接与间接之分**：cause 直接接结果（cause an accident），
    lead to 是一步步引到；impact 作名词是冲击式影响、语气重，作动词直接接宾语且
    被写作指南视为商业套话，正式写作用 affect 更稳。中文「影响」不分级，英文
    「一点影响」用 a slight effect，「巨大冲击」才用 a big impact。
    第五条是**拼写差异就是词性差异**：principle（-ple）只有名词「原则、原理」，
    principal（-pal）才是「主要的/校长/本金」；金融文本里写错会被要求重写。


31. **同一介词横跨「加」与「减」，同一动词横跨「给自己」与「给别人」** 第十八批
    按缺得最多优先补了九个词，整库最高缺口降到 2：`about` / `apart from` /
    `contain` / `method` / `pattern` / `be sorry` /
    `advertising` / `education` / `raise`。
    第一条结论是**一个介词圈住两种相反操作**：apart from 兼有 except（减）与 besides
    （加）两义，Apart from Tom, everyone came 是减法，Apart from the rent, we pay for
    parking 是加法；中文「除了」两义都包，英文想说清楚就换 besides / except。
    第二条是**「包含」要看对象是什么**：contain 是容器装内容物，include 是清单列条目，
    hold 是容量上限——中文「包含/包括/容纳」一字之差，英文是三个动词。
    第三条是**抽象工具按「可数」与「原则」分层**：method 是可列举的具体步骤，
    approach 是抽象思路，methodology 是论证设计合理性的原则体系；论文 methods 章节列做法，
    methodology 论证为什么这样做。pattern 是重复规律（不一定有方向），trend 是有方向的
    变化，paradigm 是带评价的标准样板。
    第四条是**「遗憾」的方向由消息谁来递决定**：be sorry to hear 是对收到的坏消息起反应，
    regret to inform 是主动递出坏消息；I regret doing 只指后悔自己做过的事。
    第五条是**同一动词自动他动要分开**：raise 是及物的（raise a question / raise children），
    arise 是不及物的（a question arises）；养育义上美式 raise them 不能拆，英式 bring them up
    必须夹代词。中文「提高/出现/养育」三个义，英文靠及物性与小品词切开。


32. **中文一个字，英文分两路：词性、空间层级与真实度** 第十九批
    按缺得最多优先补了九个词，整库最高缺口降到 1：`advise` / `advocate` /
    `will` / `fixture` / `bookcase` / `aisle` /
    `assumption` / `awareness` / `accountable`。
    第一条是**词尾定词性**：advice（-ce，不可数，读 /s/）与 advise（-se，动词，读 /z/）；
    advocate 动词直接接宾语（advocate reform，不加 for），名词才是 an advocate of/for，
    读音也从 /ˈædvəkeɪt/ 变 /ˈædvəkət/。
    第二条是**中文「会」字盖两种真实度**：will 表真会发生，would 表想像中的会；Will you
    直接请求有点命令味，Would you 才客气。条件句里中文母语者常错用 will。
    第三条是**空间名词看两侧是什么**：fixture 焊在墙上搬不走（furniture 可移动，
    fixtures and fittings 专指固定件），bookcase 是整件家具、shelf 只是一层板，
    aisle 两侧是座位货架（飞机上说 aisle seat），corridor 两侧是房间。
    第四条是**认知名词看「验不验」与「看多深」**：assumption 默认接受不检验（错了论证就塌），
    hypothesis 摆出来等检验；awareness 是知道有这么回事，insight 在临床特指承认自己有病。
    第五条是**责任名词靠介词分工**：accountable to sb for sth（向谁、为什么），
    *accountable of / on* 都错；它比 responsible 更强调向权威解释并接受后果。


33. **通道词的泛与专，认知词的信与疑** 第二十批
    按缺得最多优先补了九个词，整库最高缺口降到 1：`passage` / `hallway` /
    `inside` / `evident` / `anecdotal` / `intuition` /
    `consciousness` / `because of` / `instead of`。
    第一条是**通道词看两侧与范围**：passage 最泛（通路或文段），aisle 只管座位货架之间，
    corridor 是楼内长廊，hallway 是家里口语门厅。inside 是物理内部，within 是抽象不越界
    （within budget 不说 inside budget）。
    第二条是**认知词按「证据强度」分层**：evidence 名词 / evident 形容词，拼写 -ence / -ent；
    anecdotal 是零散见闻不能推广，empirical 是系统测量；intuition 是不经推理的感觉（对错未知），
    insight 是看穿结构后的深刻理解；consciousness 是清醒状态或整体观念，awareness 是知道具体一件事。
    第三条是**语法短语看后面接什么**：because 接从句，because of 接名词短语；
    without doing 是没做，instead of doing 是用另一件事替代——中文「因为」「没」在口语里都轻，
    英文靠后面成分和介词切开。


34. **责任名词分层，让步词看「克服还是划掉」** 第二十一批
    按缺得最多优先补了九个词，整库缺口全部降到 1：`premise` / `liability` /
    `proof` / `effective` / `suggest` / `responsible` /
    `in spite of` / `regardless of` / `though`。
    第一条是**责任名词按「赔不赔钱、写不写明」分层**：premise 是写明的前提句，assumption
    是默认条件；liability 是法律赔偿（能上法庭），accountability 是治理问责；proof 是足以定论的
    终点且可数，evidence 是可累积的材料且不可数。中文「责任/证明/前提」一个词，英文按强度切开。
    第二条是**词性与搭配不让混**：effective 形容词对 effect 名词（come into effect 不说 *come
    into effective*），suggest 语气轻不能接 sb to do（advise 可以），responsible 泛指职责、
    accountable 才强调向权威交代。
    第三条是**让步词看对阻力的态度**：in spite of / despite 承认障碍且克服了，regardless of
    是把因素整个划掉不管；though 口语还能站句尾，although 不能。中文「尽管/不管」都轻，
    英文靠介词与连词的位置切开。


35. **「责任」要分三层，「证词」不等于「证据」，「福利」不等于「过得不错」** 第二十二批
    按缺得最多优先补了九个词，整库最高缺口为 2（`responsibility` 与 `testimony`）：`responsibility` /
    `testimony` / `conclusion` / `liable` / `recommend` / `obvious` /
    `happiness` / `health` / `welfare`。
    第一条是**责任名词按「管、交代、赔钱」三层切开**：responsibility 是「这事归我管」，可以有责无权；
    accountability 是「出了事我要向人交代」，一定有上级看着；liability 是法律上能赔钱的那层。
    可负责而不问责（背锅的基层），也可问责而不负责执行（签字的主管）。
    第二条是**证明链上的三个位置**：testimony 是证人当庭说出的那番话（give evidence 才是「作证」这个动作），
    evidence 是可累积的材料，proof 是足以定论的终点；conclusion 是推理终点，premise 是起点。
    第三条是**词形与词性继续坑人**：liable 要赔钱或「易于」（liable for / liable to），responsible 泛指职责；
    recommend 带正面背书（recommend sb to do），suggest 只是提出供考虑；obvious 一眼看出，evident 从证据推出。
    第四条是**身心状态分层**：happiness 是情绪感受，health 是身体有无疾病，wellbeing 是综合状态，
    welfare 是政府发的补助制度。中文「幸福/健康/福利」都轻，英文靠「感受、体检、制度」三个场景切开。


36. **相关不是因果，表面不是事实** 第二十三批按缺得最多优先补了九个词，
    整库缺口全部降到 1：`apparent` / `causation` / `correlate` / `compliment` /
    `fitness` / `likely` / `joy` / `benefits` / `influence`。
    第一条是**证据链上三个不同的位置**：causation 是一个导致另一个（多米诺骨牌），
    correlation 只说两者同变（两张牌同时倒，可能有人在推），apparent 只是第一眼像。
    冰淇淋销量与溺水人数高度相关，但原因是天气热——correlation 不能推出 causation。
    第二条是**同一个概念的名词与动词要分开放**：correlate 的介词是 with（A correlates with B，
    被动 be correlated with），写成 *correlated to* 是高频错；correlation 是名词、causation 是关系本身。
    第三条是**拼写与词义一起考**：compliment（-i-，赞美）与 complement（-e-，补足）都合法，
    拼写检查不会救你；fitness（体能）与 health（有无病）一个测跑步机一个看体检单；
    likely 是中性预测，liable to 偏「易于遭坏事」（liable to error）。
    第四条是**情绪与福利涉及强弱与层级**：joy 强烈短暂，happiness 持久平静，pleasure 偏感官享受；
    benefits 是工资单上一项项补贴，welfare 是整个福利制度；influence 是慢慢渗透，affect 可以直接、物理。


37. **连接短语的真正难点是「后面接什么」** 第二十四批补的是句间衔接与介词短语，
    整库缺口早已全部降到 1，这批的九个词全靠互相引用串成一张网：
    `as a result` / `in addition to` / `as well` / `rather than` / `such as` /
    `other than` / `if not` / `in case of` / `as if`。
    第一条是**「除了」在英文里是两道相反的算术**：in addition to 是加法（原来那项算在内，
    再加一样），other than 是减法（把它拿掉，其余才算）。中文一个「除了」两向都通，
    判断只看一件事——那一项算不算在内。这一批把两向各建一个词条，让对照在复习时正面对撞。
    第二条是**结构比词义更容易错**：in case 是连词接从句，in case of 是介词短语接名词，
    所以 *in case of it rains* 不成立；as if 接从句，like 接名词（looks like rain /
    looks as if it is going to rain）；if not 两条路都能走，unless 只能接从句。
    中文「以防」「好像」后面接名词还是接句子都无所谓，英文必须先定词形再填内容。
    第三条是**取舍与替代是两种事实状态**：rather than 表偏好（I'd like tea rather than coffee），
    instead of 表已发生的替换（I had tea instead of coffee）。同理 as a result 是事实导致的后果，
    therefore 是推理得出的结论——中文「所以」一个词，英文分「事实链」与「推理链」。
    第四条是**位置也是语法**：as well 与 too 只能放句末，also 放句中，三者不能叠用；
    consequently 只能站句首或分号后，as a result 还能放句末。中文「也」「因此」位置随意，
    英文的位置本身就是一条约束。

38. **同一句中文，英文要按「谁占优、谁解释、谁更强」分家** 第二十五批以整库最高的
    四个缺口 `advantage` / `also` / `reason` / `strength` 为锚，补上言说要求与时间副词。
    `advantage` 是条件上的占优（语域中性、量不出来），`benefits` 是一项项具体福利，
    `lead` 是比分上的领先（能量出来）；`reason` 解释人的行为动机，`cause` 是客观起因，
    `causation` 是可验证的导致关系；`strength` 是扛得住多大力而不断，
    `fitness` 是整体体能，`resilience` 是压弯后弹回原状。中文「优势/原因/结实」都一个词，
    英文按「条件还是数字、动机还是起因、扛力还是回弹」分开。
    第二条是**言说动词的语气梯度**：`claim` 中性声称一个可能被质疑的事实，
    `insist` 顶着怀疑反复说，`state` 正式中性陈述，`demand` 强硬要求、直接接名词或
    that 从句（绝不加 on），`ask` 客气请求、把拒绝权留给对方，`tell` 是吩咐。
    中文「声称/坚持/要求/让」都轻，英文按「有没有对抗、有没有商量」分开。
    第三条是**时间副词看参照点**：`afterwards` 紧贴刚提到的那件事、纯副词不接宾语，
    `later` 以某个时间点算起（three hours later），`after` 是介词或连词必须带东西；
    `currently` 回答「什么时候」（正式），`actually` 回答「其实是不是」，中文常把后者误当
    「目前」。`also` 平静地补充、只能站句中，`as well` 与 too 站句末，`even` 必须带惊讶。

39. **时间词必须先问「参照点是什么」** 第二十六批补上整库最后两个双重缺口 `later` 与
    `now`。`later` 一定有个起算点（two months later），`after` 是介词必须把参照词写出来，
    `afterwards` 紧贴刚提到的那件事，`soon` 只说时间短、不给起算事件；`now` 是说话这一刻，
    `then` 是上文另一时点，`currently` 是同一当下的正式书面版。中文「之后 / 后来 / 很快 /
    现在」靠语境分，英文靠词类和参照点分。
    第二条是**「担保」是副词也能编码的信息**：`sure` 口语拍胸脯，`certain` 书面盖章、还能站
    到 `It is certain that` 里，`apparently` 隔着毛玻璃看人——明说「我不担保」，
    `obviously` 才是「明摆着」。中文「显然 / 肯定 / 听说」常混，英文用说话人的确定程度分家。
    第三条是**「便宜」和「买不起」不是一回事**：`cheap` 只比价签数字，`bargain` 是买到值的
    评价，`afford` 是钱包对价签的承受力，`broke` 是钱包空了的整体状态，`apiece` 是账本上每人
    写同一个数。中文一句话带过，英文按「价格、评价、承受力、总额、单价」各就各位。

40. **「在……上/前/对面」要先定是哪种空间关系** 第二十七批补空间位置词：`above` 只说高度、
    不接触也不越过，`over` 含越过或覆盖，`on` 必须接触；`in front of` 是空间前面，
    `before` 是时间之前；`opposite` 本身可作介词直接接名词，`across` 要加 from 才表对面。
    中文「上/前/对面」一个方位词通吃，英文按接触、方向、词形分开。
    第二条是**程度副词挑搭档**：`completely` 只能配不可分级的绝对形容词（exhausted、
    different），`quite` 配可分级形容词时只是「相当」；`exactly` 是分毫不差，与 `almost`
    的「差一点」互斥；`essentially` 谈本质，`basically` 是概括，`generally` 是通常。
    中文「完全/正好/说到底」常叠加，英文先看词的搭配和层面。
    第三条是**「猜」和「通知」也有词性门槛**：`guess` 随口一猜、不打算验证，`hypothesis`
    才是可查证的假设；`idea` 是点子，`insight` 是洞见；`inform` 是动词、`information` 是名词，
    中文「通知」两用时不能把 information 当动词。

41. **中文的「一般来说 / 基本上」其实是三件事** 第二十八批以整库唯一的双重缺口
    `generally` 为锚，把频率、比例、本质分开：`generally` 是通常、可被反例推翻，
    `mostly` 是大部分、明确留例外，`basically` 是抓要点，`essentially` 是谈本质。
    同批补的 `alone` 是「此刻没人在旁」的状态，`only child` 才是「独生子女」的身份。
    第二条是**「说 / 写 / 信」的主语方向**：`talk` 是有来有往的闲聊，`speak` 更正式；
    `write` 的主语必须是执笔的人，物作主语「信上写着」要用 `say`；`trust` 直接接宾语，
    `rely` 必须带 on——中文「说」「靠」都不挑词，英文按方向和介词分。
    第三条是**「试 / 忍 / 防」的语域与结构**：`attempt` 书面、只说试了一次，`try` 口语；
    `bear` 正式、常用于 can't bear，`put up with` 口语、强调长期容忍；
    `prevent` 书面、防患于未然，`stop` 口语、当场拦下，两者都用 from doing。

42. **褒贬和身份都藏在形容词的形态里** 第二十九批补性格词：`aspiring` 只能作前置定语，
    说的是「有志成为、还没当上」（an aspiring doctor），`ambitious` 才能作表语说目标高；
    `assertive` 是敢表达而不压人（褒义），`aggressive` 一定带攻击意味。中文「强势/有抱负」
    两义都沾，英文靠句法位置和褒贬分开。
    第二条是**单据与身份看时间点**：`bill` 是付款前的索款单，`receipt` 是付款后的凭证；
    `bag` 是一只数得清的包，`luggage` 是全部行李的不可数总称；`bankrupt` 是法院宣告的
    法律状态，`broke` 是口语的「赔光了」。中文「单据/行李/破产」都不分前后与法律程序，
    英文按时间点、可数性和是否走程序分开。
    第三条是**一个词的两张脸必须在义项层拆开**：`affected` 主语是地区时是「受影响的」，
    主语是人的举止时是「做作的」；`as though` 与 `as if` 同义但更书面；
    `pay` 两条公式 pay + 钱、pay for + 东西，价格由 for 引出时动词是 sell / buy。

43. **「到 / 取 / 管」要先问是过程还是结果、单程还是来回** 第三十批补动作动词：`reach` 是
    到达的结果（还接 agreement / decision），`approach` 是接近的过程；`fetch` 是出去再回来的
    一个完整来回，`bring` 只说朝这边带来；`manage` 偏书面、讲职责与决策，`run` 口语、讲实际
    操持。中文「到/拿/管」都不挑，英文先定终点、路径和语域。
    第二条是**欠、租、息都要看时间点和方向**：`owe` 是「欠着没还」的状态，`borrow` 是借钱到手
    那一下的动作；`rent` 付钱给商家租用、还的是同类物，`borrow` 免费借、还的是原件；`interest`
    与 `principal` 是配套的利息与本金，中文「还贷」不说是哪一笔。中文「借」一个词管两个方向，
    英文按动作与状态、免费与付费分开。
    第三条是**偏好与情绪要按结构和强度落地**：`prefer` 用 prefer A to B 与 to do / -ing，
    `would rather` 才接动词原形并用 than；`pleasure` 是持续的精神享受，`joy` 是爆发式情绪；
    `funny` 一定引发笑声（还能表示「奇怪」），`interesting` 只是吸引注意。中文「更喜欢/快乐/
    有意思」都很宽，英文按句式、强度和是否有笑声分。

44. **「知道」和「会用」是两种东西** 第三十一批补学习词：`knowledge` 是知道多少、可以零散，
    `literacy` 是够不够用、能不能判断——读过一百篇财经报道不等于能识破高息陷阱；
    形容词 `literate` 才能修饰人（a literate population），名词 `literacy` 不能；`illiteracy`
    是群体统计口径，说某个人不识字要用 `illiterate` 或委婉的 can't read or write。
    中文「知识/识字」不分词性与统计口径，英文分。
    第二条是**转述的三种力度**：`mention` 顺口提到就过，`bring up` 特意摆上桌等回应，
    `quote` 逐字照搬并标出处，`borrow` 是把外来成分吸收进来长期用、通常不注出处。
    中文「提一下/引用/借用」形似，英文按要不要展开、是否逐字、是否注来源分。
    第三条是**三个容易串介词的动词**：`persist in doing` 是自己不停（执拗），
    `insist on doing` 是要求别人；`postpone` 正式、宾语整块跟着走（postpone it），
    `put off` 口语、代词必须夹中间（put it off）；`quit` 是彻底不干了（辞职、戒烟），
    过去式同形，`stop` 只是不再继续，不能说 stop one's job。

45. **中文「花时间」不区分谁在花** 第三十二批补资源词：`spend` 一定人作主语，结构是
    spend time on sth / spend time doing；`take` 用 it 作形式主语（It took me two hours）；
    `cost` 的主语是东西。同批的 `sell` 是动词、`sale` 是名词，中文「这家店卖衣服」直译成
    sales 就错了。`income` 是按期间的净额，`receipts` 是当天实际收到的流水，财报里用复数。
    中文「花/卖/收入」都不分词性和主语，英文三样都要对。
    第二条是**「看起来」的线索来源**：`look` 靠肉眼所见（You look tired），`seem` 可以基于
    声音、语气、推理；`understand` 是内容层面的懂，没听清要用 `catch`（I didn't catch your
    name），对外人说话先说 catch 更礼貌；`instinct` 是天生本能，`intuition` 是经验攒出来、
    说不清过程的判断。
    第三条是**褒贬和词性会改变同一个中文词**：`greedy` 贪财是贬义，`ambitious` 想成事是中性或
    褒义；`optimistic` 讲对结果的判断，`ambitious` 讲目标高低，所以「目标太乐观」要说
    target is too ambitious；`fair` 是形容词，修饰动词必须换成 `fairly`，位置一错整句就废。

46. **三个「约束」说的不是一件事** 第三十三批把它们拆开：`restraint` 是主动克制
    （show restraint），`restriction` 是人为禁令（put a restriction on smoking），
    `limitation` 是自承不足（limitations of the study），`constraint` 才是客观条件卡住你。
    论文里 limitations 与 constraints 各有分工，不能互换。
    第二条是**单据与数字各有口径**：`data` 是原始读数（informations 这个复数不存在），
    `revenue` 是会计口径的营业收入（财报里 sales 恒用复数），`invoice` 是付款前寄来的索款单，
    `receipt` 是付款后给的凭证。中文「资料/营收/发票」都不分口径，英文按是否整理、是否会计科目、
    付款前后分开。
    第三条是**「看法」的中性与褒贬**：`opinion` 随便有看法就行（in my opinion），
    `view` 是中性视角（point of view），`insight` 则预设你看到了别人没看到的那一层，是夸人。
    `efficient` 说的是投入产出比（省一半电），`effective` 说的是确实达到效果；有效可以费钱，
    高效也可能达不到目的。中文「有效」两个意思都管，英文分结果和成本。

47. **「拉、追、取」各有别的说法在旁边** 第三十四批补动作词：`pull` 是通用的拉，
    `draw` 平稳从容（拉窗帘），`drag` 拖重物磨蹭；`chase` 及物、强调追上抓住，`run after`
    可以只是跟着跑；取钱 `withdraw` 美式常用，`draw on` 却是「动用存款」，介词一换意思就变。
    中文「拉/追/取」都不挑词，英文按力度、是否及物、介词分。
    第二条是**「上升」的主语决定动词**：`rise` 主语可以是太阳、价格（具体），`arise` 只用于
    抽象事物出现（a question arose）；`happen` 中性记录发生什么，`go on` 带关切或质问；
    `stagnant` 是带贬义的停滞（死水、死气沉沉的经济），`stationary` 只是没变。
    第三条是**「说好话/坏话」也有语域**：`praise` 是正式公开表扬，`compliment` 是私人一句客气话；
    `condemn` 是正式公开谴责，`damn` 只活在 damning evidence 这类固定搭配里；
    `publicity` 中性让人知道（新机宣传也能用），`propaganda` 一定贬义、操纵立场。
    中文「夸/骂/宣传」不分正式私人、中性贬义，英文分。

48. **「做调查」和「配人手」的宾语不是一类** 第三十五批补实施与让步：`conduct` 偏学术新闻
    语域、宾语是 research / survey / interview，`carry out` 从命令到修桥都能接；`employ` 宾语是
    人（The company employs 200 people），`staff` 作动词宾语是场所（The hospital is staffed by
    volunteers）；`guide` 带路还讲解，`lead` 只是走在前头。
    第二条是**违反与投降分语域**：`violate` 是法律文书的违反（the law / rights / a treaty），
    `break` 是日常的规则、承诺；`surrender` 是举白旗的军事投降，`give in` 是吵架后让一步。
    第三条是**「撑多久」和「多快回弹」不是一件事**：`endurance` 比时间跨度（马拉松），
    `resilience` 比受创后的恢复速度（灾后重建）；`steady growth` 是匀速还在涨，`stationary`
    是线拉平了；`momentum` 是带着势头往前，`inertia` 是该变而不变。

49. **「执行法规」与「盯住一个区域」互换了宾语就错了** 第三十六批补实施与器物：`enforce` 的
    宾语是规则本身（enforce the law / a ban），`police` 的宾语是区域或活动（police the area）；
    `deter` 接 sb from doing 且带威慑，`put off` 只是让人没兴致，还要说 put sb off doing。
    第二条是**词性一变，词义也跟着变**：`propagate` 是中性动词（传播观点、疾病、植物），
    `propaganda` 是贬义名词（操纵立场的片面信息），词源相同也不能互换；`promotion` 为自家商品
    造势，`advocacy` 为别人争权益；`negotiate` 谈合同条约，`bargain` 只围着价钱，且常常不带宾语。
    第三条是**可数不可数决定能不能一件件数**：`device` 可数（three devices），`equipment`
    不可数（没有 equipments）；`facilities` 是成套配备与服务，`street furniture` 是不可数集合名词
    （长椅、路灯、路牌）；`entryway` 只是进门那一小块，`hallway` 是往里延伸的过道。

50. **「一段」「一套」「一个说法」各有具体所指** 第三十七批补篇章与主张：`paragraph` 是排版
    切分出的段落，`passage` 是内容上的一段文字，可以跨段；`a set of tools` 是配套使用的一套，
    `a series of accidents` 是接连发生的一串；`model` 是能拿来算的简化表示，`paradigm` 是它背后
    的假设框架。第二条是**站出来说和站出做不是一回事**：`champion` 真去捍卫（挡在推土机前），
    `advocate` 主要靠说服舆论；`defence` 是法庭上针对某个案子的辩护，`advocacy` 是庭外为群体争取；
    `state` 是中性正式地把事实说出去，`claim` 则暗示有人不信、要证据。
    第三条是**倾向的时间尺度不同**：`habit` 是已定型、可好可坏的习惯，`tendency` 是不自觉、
    略带贬义的模式，`inclination` 只是此刻的意愿；`individuality` 是「和别人不一样」的特质，
    `individualism` 是「个人优先」的立场。

51. **「找钥匙」和「搞研究」不是同一种查** 第三十八批补探究与构成：`search` 找具体东西
    （searched for the keys），`research` 是系统调查（research into the causes）；`solve` 是问题
    彻底没了，`deal with` 只是着手处理，未必搞定；`intend` 是正式明确的意图，`mean to` 自带
    「本来想但没做」的遗憾。第二条是**主语决定用哪个「组成」**：`Twelve lectures constitute the
    course` 部分在前，`The course comprises twelve lectures` 整体在前；`link` 语气强、暗示因果，
    `correlate` 只说一起变化；`complementary` 是互补（有 e 表完整），`complimentary` 是免费或称赞
    （无 e）。第三条是**中性立场不等于贬义品质**：`collectivism` 与 `individualism` 只是价值排序
    的两个方向，`independence` 是不依赖人的状态，`selfishness` 才是损人利己的贬义词。

52. **「保管」「隐瞒」「抓住」看的都是时间点** 第三十九批补显隐与破坏：`clear` 是表述不含糊，
    `apparent` 只是看着像；`keep` 是持续留存（keep the receipt），`hold` 只是此刻攥着；
    `secrecy` 是有人想知道而偏不让（in secrecy），`privacy` 是本就该归我管。
    第二条是**「毁」「抓」「说动」各有分寸**：`ruin` 不可挽回（ruined his reputation），
    `screw up` 还能补救；`grab` 是猛地一把抓住的动作，`get hold of` 讲的是终于弄到手的结果；
    `sway` 是当场把立场说翻边，`influence` 是多年慢慢塑造。
    第三条是**器物与沟通也按场景挑词**：`rack` 是挂钩或格子（luggage rack），`shelf` 是平托板；
    `main reason` 口语，`principal` 正式；`suggestion` 是一个可数的点子（make a suggestion），
    `advice` 是不可数的一整套判断，不能说 a useful advice。

53. **「停一下」「降一点」「只给我看」各有各的动词门槛** 第四十批补停与放、减与分、私与独：
    `pause` 是主动按住一个还在走的进程（pause the video），`break` 是两段活动之间自然插入的中场；
    `rest` 是停下来把体力补回来（术后静养），`take a rest` 与 `take a break` 的时间尺度不同；
    `shelve` 是把计划放上架、无限期不推进，`postpone` 必须带新时间，`cancel` 是彻底作废。
    第二条是**「往下调」「分下去」「让多少」都得看宾语**：`reduce` 的宾语是被调低的量
    （reduce costs by 20%），价格自己跌只能用不及物的 `fall`；`discount` 的宾语是商品；
    `distribute` 是按份发到每个人手上，`divide` 只是切开，`deal` 作动词基本只用于发牌；
    `30% off` 是副词短语，`a 30% discount` 是名词短语，叠成 *a 20% off discount* 就错了——
    再加一层：中文报剩下的（打七折），英文报离开的（30% off），方向正好相反。
    第三条是**归属、封闭、独处三件事不能混用一个词**：`personal` 只说「属于我这个人」
    （personal opinion），既不评价证据也不表示不对外；`private` 才强调与公共隔开
    （in private，不是 *in privacy*）；`solitude` 是自己选的、可以享受的独处，
    `loneliness` 才带难受，`privacy` 是被保护起来的边界。中文一个「私人」「孤独」把三层全说完了。

54. **「坏了」「不少」「不可能」都要问一句：到什么程度、能不能数、归谁管** 第四十一批补损伤、
    整体与依据：`damage` 是受损但仍能用的损失，不可数（any damage），复数 `damages` 在法律
    语域专指赔偿金——同一串字母换个数就换了意思；`break` 是断成几块、彻底不转，`ruin` 是不可
    挽回。第二条是**强度词要看有没有真动手**：`violent` 一定造成实际的力与伤害，
    `aggressive` 只是态度凶，中文一个「凶」把两步都说完了。
    第三条是**后缀能把意思翻面**：`hard` 的副词就是原形（work hard），加 `-ly` 的 `hardly`
    是「几乎不」——`She studies hard` 与 `She hardly studies` 只差四个字母，说的是相反的两件事。
    第四条是**一个词管一个人还是一群人**：`whole` 只接单数可数、位置在冠词后（the whole book），
    `all` 位置在冠词前；`employee` 可数、指一个人（200 employees），`staff` 是不可数的全体，
    既不能指单个人也不能直接跟数字，`personnel` 更进一步，语域正式、偏管理档案口径
    （the personnel department，不是 staff department）。
    第五条是**「依据」要问是推的还是测的、是谁的经验**：`theoretical` 从原理推出，数据表可以是
    空的；`empirical` 从测量得来，可以没有理论解释；`experiential` 说的却是「通过做来学」，
    主语是人和课程（experiential learning）——三个词都能译成「经验的」，落点分别是原理、数据、人。

55. **「行李」「坏了」「当然」都在考同一个问题：中文合起来的，英文在哪切开** 第四十二批补
    行李与器物、处理与举例、制度与关系。第一条是**可数与不可数的分界落在「一只」还是「一堆」**：
    `suitcase` 是可数的一只箱子（pack a suitcase），`luggage` / `baggage` 是箱子加背包的总和，
    不可数，两件说 two pieces of；`baggage` 还多一层「心理包袱」（emotional baggage），
    `luggage` 没有——同一对近义词，引申义只长在其中一个上。器物同理：`clock` 挂墙或摆桌上，
    `watch` 戴手腕，中文「钟表」是合称，英文按「在哪儿」分。
    第二条是**一个「坏了」要问是碎裂还是停摆**：机器、车辆一律 `break down`，单用 `break`
    只剩「砸碎」；一个「处理」要问办完没有，`deal with` 只管着手，`solve` 才是问题没了。
    举例也一样：`for example` 能独立成句、两侧加逗号，`such as` 只嵌在名词短语里。
    第三条是**同一个词靠主语换义、靠语域换味**：`depend on` 主语是结果时是「取决于」，
    是需要支持的一方时是「依靠」，中文「靠」两个字盖住两种；`in fact` 补的是更有分量的事实，
    偏书面、少落句末，`actually` 更口语、常带纠错；`of course` 兼着「理所当然」和「我同意」
    两个功能，因此在争论里最容易被读成敷衍——要强调证据明显，换 `obviously` / `clearly`。

56. **近义词不是「换一个词」，而是换一个说话姿势** 第四十三批补语气层级、依赖与因果、
    制度词汇。第一条是**语气里有没有把听话人拉进来**：`clearly` 只说「证据清楚」，
    `obviously` 却预设「你也该同意」，对客户说就是冒犯；`literally` / `figuratively` 是
    「字面／比喻」的一对，`scarcely ... when` 与 `hardly ... when` 同构但更正式，
    `than` 只属于 `no sooner`。
    第二条是**「靠」字要看靠的是什么**：`rely on` 是信得过、能托付，`depend on` 只是
    离不了、还能表「取决于」，`count on` 是把它算进计划——中文一个「靠」把三种姿势
    全糊住了；`due to` 更正式、常作表语，`because of` 作状语，`because` 后接从句。
    第三条是**制度词要问「管到哪一层」**：`requirement` 是清单上必须做到的一条，
    `constraint` 是解必须落在其中的边界；`relationship` 是一切连接的总称，
    `correlation` 专指统计同变；`transparency` 只让人看得见，`accountability` 才追到
    具体的人。中文一个「要求」「关系」「公开」各盖两层，英文按管到哪一层分。

57. **少一个介词、多一个连字符，整句话就换了意思** 第四十四批补拼写与书写、短语边界、
    语篇与语用。第一条是**位置决定选词**：`owing to` 与 `due to` 同义，前者多作状语放
    句首（Owing to traffic, the train was late），后者常跟在 be 后作表语；`stationery`
    是文具、`stationary` 是静止的，拼写检查不会报错，只会让句子莫名其妙；`well-being`
    与 `wellbeing` 都对，但同一篇文档要统一。
    第二条是**介词是边界**：`personal space` 是身体周围的距离，`privacy` 是信息边界；
    `come up` 是「问题自己冒出来」，加 `with` 才是「谁想出方案」；`give in to` 的 `to`
    引出让步对象，漏了就把「向压力让步」说成「给出压力」。
    第三条是**同一个补充，看站在什么场合说**：`openness` 是愿意听的敞开态度，
    `transparency` 是制度上可查；`furthermore` 写论文推进论证，随口补充用 `besides`；
    `Never mind` 温和地接受道歉，`Forget it` 却可能带不耐——中文一句「没事」通向三个语气。

58. **动词的方向、词性和「听到还是听见」都要靠语境定** 第四十五批补运动与竞速、
     词性转换、认知与相遇。第一条是**同一个「跑」差在有没有对手和目标**：`jog` 是
     慢跑锻炼，`run` 是中性的跑，`sprint` 是全力冲刺；`walk` 始终有一只脚着地，
     `stroll` 只是悠闲逛，`race` 才有对手和名次——中文一个「跑」把三件事都盖住了。
     第二条是**词性一换，方向和场合也换了**：`loan` 作动词多为美式金融语境的贷出，
     日常小物件借出仍是 `lend`，借入才是 `borrow`；`receive` 是客观收到，`accept`
     是主观接受；`equip` 是动词配齐设备，`equipment` 不可数，不能写成 *equipments*。
     第三条是**「知道」「碰头」「听见」分的是状态与过程**：`know` 是早已掌握的状态，
     `learn` 是获得新知的过程；`meet` 是初次见面或约好碰头，交往义的 `see` 常用进行时；
     `hear` 是声音自己进耳朵，`listen` 是主动去听。中文一句话不标这些差别，
     英文用动词本身和搭配守住它们。


59. **「接受」看态度，「适合」看对象，「想到」看是不是脱口而出** 第四十六批补
     接受与获得、听说与学习、适合与速度。第一条是**收下东西要问有没有点头**：
     `receive` 只是东西到了手里，`accept` 才是主观愿意要；`recipe` 是厨房里的菜谱
     （p 发音），`receipt` 是收银台的小票（p 不发音）；`furnish` 摆家具让房子能住，
     `equip` 配工具让人能干活。第二条是**「听」和「学」都分主动与结果**：
     `listen` 是主动把注意力送过去，必须加 to；`hear` 是声音自己撞进来；
     `learn` 是从不会到会的过程，`know` 是已经会了的状态，`study` 只说下功夫
     不保证结果。第三条是**介词和语域决定词义**：`suit` 直接接人（颜色款式适合你），
     `fit` 只管尺寸；`speed` 是仪表盘上的速率，`momentum` 还带质量和方向；
     `stroll` 自带「悠闲」不能加 fast；`think of` 是脑子里冒出来，
     `come up with` 是把成形方案拿出来。中文一个「适合」「想」盖住太多，
     英文靠介词和语域把它们拆开。


60. **「有兴趣」写在词尾，「承认」看有没有人逼你，「适合」看比的是什么** 第四十七批补
     认知与了解、交往与制度、搭配边界。第一条是**谁有感觉，看词尾**：`interested`
     说的是人有兴趣（I'm interested in art），`interesting` 说的是事有趣（The show was
     interesting）；`be interested in` 后面接名词或动名词，`*interested to art*` 缺了介词
     又选错了词尾。`overhear` 再补一层：`listen to` 是主动把耳朵送过去，`overhear`
     是无意撞见别人的话，主语反而是「不小心」的那个人。第二条是**「承认」分自愿与被迫、
     事实与入场**：`admit` 是自己不情愿地松口（admit a mistake），`confess` 偏认罪
     （confess to a crime），`acknowledge` 是中性地承认一件事存在；同一个 `admit`
     还有「准许进入」的第二义（be admitted to hospital），靠宾语是人还是错事分开——
     所以它必须拆两个义项、各配一条 `contrast`，否则「承认错误」的卡会给「入院」的提示。
     第三条是**「提供」的交接方向写在句型里**：`provide sb with sth` 与
     `provide sth for sb` 是同一件事的两个视角，`supply` 偏批量供货（supply the market
     with goods），`offer` 是主动提出、对方可以不接。中文「提供」一个词，英文靠
     「谁在前、用 with 还是 for」编码。第四条是**同一个名词里住着比赛与竞争**：
     `competition` 既指一场有规则的比赛（enter a competition），也指两家抢同一块市场
     （competition for the contract）；`contest` 更像有评委的打分赛，`rivalry` 是长期敌对。
     第五条是**三个词形只差一个词，语义全变**：`used to do` 是过去常做（现在不做）、
     `be used to doing` 是已经习惯、`get used to doing` 是正在变习惯——本批把这三条
     写进同一张辨析网，`.used to` 与 `get used to` 双向对齐；`come up to`（走近／达到标准）、
     `come up with`（想出）、`come up`（问题自己出现）同理；`fit`（尺寸合身）、
     `suit`（颜色款式适合）、`match`（两件东西彼此相配）三者互不代替。
     第六条是**短语词头的答案必须带上整条短语**：`come up to` 的 production 卡写成
     `A stranger came up to me ...` 仍被判「答案没出现词头」，因为校验器只看实词 `come`
     与 `up`（`to` 是功能词）；改成将来时的 `will come up to you` 让整条短语原形出现在
     答案里才过关。**答案里带出词头，卡才真的属于这个词。**


61. **「配」「比」「认」三组词各有一道分界线** 第四十八批补相配与竞赛、速度与动作、
     承认与判断。这批是从「被引用却查不到」的缺口里按次数排出来的：`match` 被
     `fit` / `suit` / `complement` 五处引用却一直没建档，`sprint` 被 `jog` / `run` / `race`
     引用四次，`confess` / `deny` / `acknowledge` 则是 `admit` / `claim` 的正反两端。
     第一条是**「配」要看主语是几件东西**：`match` 是两件并列的东西彼此相配（领带配衬衫），
     主语与宾语都是物；`fit` 是一件东西和人或者孔位吻合（鞋合脚、钥匙开锁）；
     `suit` 是一件东西配不配得上某个人（颜色适合你）。三条都译成「合适」，
     但主语的个数与性质完全不同，这是本组最容易被中文「合适」抹平的地方。
     第二条是**「比」要看有没有评委和有没有对手**：`contest` 是有规则、有评委打分的比赛
     （演讲、烘焙），`match` 是双方在场地里对打的一场球赛，`race` 只比谁更快或先到，
     `competition` 最泛、还能指市场上无形的争夺。`sprint` 则根本不是一个层级的词——
     它只是比赛里那一段全速冲刺，所以「最后冲刺决定比赛」是 The final sprint decided
     the race，主宾绝不能对调。第三条是**「承认」是一个光谱，从轻到重排开**：
     `acknowledge` 最中性、常带书面语色彩，只是把一件事登记为真（The report
     acknowledges that the data are incomplete），还能引申为「确认收到」与「公开致谢」；
     `admit` 常带不情愿（admit a mistake）；`confess` 最重，专指坦白自己做的错事
     （confess to a crime）；`deny` 则站在整条线的反方向，是否认。**同一批里
     `admit` 被拆成「承认」与「准许进入」两个义项**——它的第二个义项几乎只活在
     `be admitted to hospital / university` 这个被动结构里，中文「入院」「录取」
     是两个词，英文共用一个动词，靠 `to` 后面的场所判断。第四条是**多义项必须配多组辨析**：
     `contest` 的名词义对 `competition` / `race`，动词义对 `compete`（及物 vs 不及物）；
     `pace` 的名词义对 `speed`（可控节奏 vs 客观数值），动词义对 `walk`（焦躁踱步 vs 中性步行）；
     `tie` 的三个义项分别是平局、拴系、领带/绳结/平局，各配一条负迁移。
     只写一条通用辨析，答案页就会把「领带」的提示发到「打平」的卡上。


62. **否定、边界、关联与「力」的四组分界线** 第四十九批补否定、边界与条件、关联与判读、推力与动作。这批仍按「被引用却查不到」挑：
`no` 被 `all/every/some/without` 引用，`out of` 被 `from/into` 引用，`whether` 与 `if` 互为辨析两端，`relate` 被 `correlate/link/tell` 三处引用，`signify` 与 `mean` 互为正式与日常的两端，`noteworthy` 与 `interesting` 互为客观与主观的两端，`force`/`drive`/`impetus` 分别被 `momentum`/`strength`/`take`/`walk` 引用。
本批第一次让 `no` 与 `not` 分家：`no` 是限定词，直接贴在名词前，句子里不再挂 `not`；`not` 否定动词，要挂在助动词上。第一次让「从」分家：`from` 只标起点，`out of` 必须真的从里面跨出来——`came from the office` 只是从那边过来，`came out of the office` 才是从办公室里走出来。第一次让「是否」分家：`whether` 比 `if` 挑位置——句首主语从句、介词后、紧接 `or not` 三处只有它能站。
关联组里 `relate to` 是宽泛关联或共鸣，`correlate with` 才要求可测数据；`signify` 是符号性的正式表示，日常问词义只用 `mean`；`noteworthy` 客观冷静地「值得记一笔」，`interesting` 一定带主观关注。推力组让三种「力」各归其位：`force` 是施加或撞击的那股力，`momentum` 是运动物体带着的量，`impetus` 是启动的那一下外部推力；`drive` 是自己握方向盘，`take` 是搭乘。
多义词照样配多组辨析：`no` 的限定词义与 `not`/`without` 相对，副词义与 `none` 相对；`out of` 的空间义与 `from`/`into` 相对，用尽义与 `lack` 相对；`whether` 的疑问义与让步义各配一条 `if` 的负迁移。`relate` 的新辨析也补齐了 `link`/`tell` 的双向回指，整库对称性保持零警告。

## 扩展方向

- 接 LLM：`src/generate.js` 已把 `prompts/*.md` 装配成 system + user 并附带 schema。
  你只需发请求 → `extractJson` → `validateEntry`，**校验器就是提示词的执行器**。
- 换模型不换规则：质量约束在代码里，不在模型里。
- Anki：已支持 `.apkg` 导出，含三模板、音频 `media`、复习进度与**完整 `revlog` 曲线**
  （`docs/anki-export.md`）。
