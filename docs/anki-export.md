# Anki 导出

把 `*.cards.json` 变成可直接导入 Anki 的 `.apkg`（含牌组、三种题型的独立模板、
CSS、音频与复习进度）。

## 用法

```bash
# 单个词条（cards 文件默认按 .entry.json → .cards.json 推断）
node src/cli.js export examples/bargain.entry.json -o bargain.apkg --inspect

# 或走 npm 脚本
npm run export

# 整库导出（data/entries + data/cardsets，顺带带上 data/state 的进度）
npm run export:all

# 自定义牌组名 / 音频目录
node src/cli.js export examples/bargain.entry.json --deck "雅思核心词" -o ielts.apkg --media assets
```

| 参数 | 作用 |
|---|---|
| `--all` | 整库导出；与单个文件互斥，不能再给位置参数 |
| `--entries <目录>` | `--all` 时的词条来源，默认 `data/entries` |
| `--cards <目录>` | `--all` 时的题库来源，默认 `data/cardsets` |
| `--state <目录>` | 复习状态来源，默认 `data/state`；目录不存在等于全新导出 |
| `--history <目录>` | 复习历史来源，默认状态目录的兄弟目录（`data/history`） |
| `--media <目录>` | 音频相对路径的基准目录，默认当前目录 |
| `--no-progress` | 不带复习进度，全部按新卡导出，也不写 `revlog` |
| `--no-history` | 只读状态不读历史，`revlog` 退化为最后一条 |
| `--inspect` | 导出后回读 `.apkg`，打印表结构、模型数、媒体数、每张卡的进度 |

导入 Anki：`文件 → 导入 → 选择 .apkg`。词条会出现在牌组「DicPlus · 英汉记忆词典」下。

## 三个模型，而不是一个

每种题型是一个独立的 note type（模型），各带一个模板：

| 模型 | 正面 | 标签 |
|---|---|---|
| `DicPlus 记忆卡 · 主动回忆` | 只有题目 | `dp::recall` |
| `DicPlus 记忆卡 · 搭配填空` | 词头 + 音标 + 题目 | `dp::collocation` |
| `DicPlus 记忆卡 · 产出造句` | 词头 + 音标 + 题目 | `dp::production` |

**为什么拆开而不是靠一个开关字段？** 早期版本用一个 `ShowWord` 字段控制
「正面是否显示词头」，三种题型共用一套模板。问题在于：

- 题面差异是**结构差异**，不是内容差异。主动回忆的正面永远不该有词头，
  搭配填空的正面永远该有——这是模板的属性，不是数据的属性。
- 一个字段同时承担「渲染开关」和「内容」两种职责，模板里就必然出现条件判断；
  哪天想给搭配题加「挖空前后的搭配提示」，条件会越堆越深。
- 独立的模型意味着在 Anki 浏览器里可以按 note type 精确筛选，
  也能给不同题型配不同的牌组选项（比如产出题放宽 desired retention）。

模型 id 由题型稳定派生（`1721000000002 + 题型序号`），所以重复导入仍然命中
同一个模型，不会每导一次多出一套。

所有卡片额外带 `DicPlus` 与 `dp::cefr-<等级>` 标签，便于按难度筛选。

## 卡片结构

9 个字段，三种题型共用（只有模板不同）：

| # | 字段 | 内容 |
|---|---|---|
| 0 | `FrontWord` | 词头（**始终存**，用于排序与查重） |
| 1 | `Phonetic` | 英式音标 |
| 2 | `Prompt` | 题目 |
| 3 | `Answer` | 答案 |
| 4 | `Detail` | 释义 + 例句 + 搭配 + **本义项**的易错点 |
| 5 | `Distractors` | 干扰项及「为什么错」 |
| 6 | `Grading` | 评分要点 |
| 7 | `Source` | 来源标识（词头/义项/题型） |
| 8 | `Audio` | `[sound:...]` 引用，无音频时为空 |

**`FrontWord` 为什么始终存词头？** 即使主动回忆卡的正面不显示它。
Anki 的 `sfld`（排序字段）与 `csum`（重复导入的识别依据）都来自 `sortf` 指向的字段。
把 `FrontWord` 留空，Anki 会按空值排序，重复导入也认不出同一张卡。
所以词头始终存，只是主动回忆的模板不渲染它。

**`Detail` 里的易错点按义项取。** 多义词的负迁移是逐义项写的
（`memory.contrast[].sense_id`），随便取第一条会把「折扣」的坑贴到「协议」的卡上。
取不到专属条目时才退回第一条兜底。

## 音频

`entry.phonetics.audio.brE` / `.amE` 指向音频文件，导出时打进 `.apkg`：

```
collection.anki2
media            {"0": "dicplus-bargain-brE.mp3", "1": "dicplus-bargain-amE.mp3"}
0                英式音频字节
1                美式音频字节
```

要点：

- **ZIP 里的条目名是编号，不是文件名。** 真实文件名只出现在 `media` 清单里。
  直接把文件名当条目名，Anki 会导入成功但播不出声音——它只按编号找文件。
- 文件名由词头 + 语言派生（`dicplus-<headword>-<brE|amE>.<ext>`），
  所以同一份音频被三张卡引用也只打包一次。
- 相对路径按 `--media` 解析；URL 不下载（离线导出不该偷偷联网）；
  文件缺失只告警。三种情况都不打断导出——缺音频不该挡住文字卡。
- 没有音频时仍然写 `media`（内容为 `{}`），比缺这个条目更少踩第三方导入器的异常分支。

## 复习进度

导出时默认读 `data/state`，把本地 FSRS 状态写进 Anki 的调度字段：

| 本地状态 | Anki `cards` |
|---|---|
| 无 `lastReview` | `type=0 queue=0`，`due` = 队列位置 |
| `state=learning` | `type=1 queue=1`，`due` = unix 秒，`left=1` |
| `state=learning` 且 `relearn=true` | `type=3 queue=1`（重学），其余同上 |
| `state=review` | `type=2 queue=2`，`due` = 建库日算起的天数，`ivl` = 天数 |

FSRS 的 S/D 写进 `cards.data` 的 JSON：`{"s": …, "d": …, "lrt": …}`。
这是 Anki 自己也用的字段，导入后它直接接管，不需要重新学一遍。

### 完整复习曲线（`revlog`）

`study` 每作答一次就往 `data/history/<key>.jsonl` 追加一行（只追加、不重写），
导出时逐行翻成 `revlog`，所以 **Anki 里的复习曲线与本地一致**，不是只留最后一条。

每行记录的字段与 `revlog` 的对应关系：

| history 字段 | `revlog` 列 | 说明 |
|---|---|---|
| `at` | `id` | 毫秒时间戳；同毫秒顺延，见下 |
| `grade` | `ease` | 1–4，只写真评过的 |
| `stateBefore` + `relearnBefore` | `type` | 0 学习 / 1 复习 / 2 重学，取**作答前**的状态 |
| `intervalDays` / `intervalMinutes` | `ivl` | 正数=天，负数=秒 |
| `prevIntervalDays` / `prevIntervalMinutes` | `lastIvl` | 同上 |
| `difficulty` | `factor` | `((D−1)/9 + 0.1) × 1000`，学习阶段写 0 |
| `elapsedMs` | `time` | 作答耗时（毫秒），封顶 60 秒；没记时间写 0 |

`type` 和 `ivl` 的取值时机不同，这点最容易搞错：Anki 的 `type` 来自
`current.revlog_kind()`（**作答前**），`ivl` 来自 `next.interval_kind()`（**作答后**）。
所以「学习卡毕业」这条记录是 `type=0` 配正数天数，不是 `type=1`。

同理，`type=2` 不能用 `lapses > 0` 判定：新卡第一次按 Again 也会 `+lapse`，
但它从没毕业过，Anki 那边算学习。用状态里的显式 `relearn` 标记才准。

**旧数据兼容。** 只有 `data/state` 没有 `data/history` 时（例如从旧版本升级），
退化为用状态里的 `lastGrade` 补**一条**记录——这已经是能拿到的最真实信息。
连 `lastGrade` 都没有就**不写**：编一个假评分会被 Anki 拿去算 retention
和优化 FSRS 参数，比少一条危害大得多。

`revlog.id` 是毫秒时间戳且为主键。同一毫秒内导出的多张卡自动往后顺延几毫秒，
避免主键冲突。

**`revlog.time` 是真实作答耗时**，由 `askCard` 从「题目出现」记到「评分落键」，
截断到 60 秒（Anki 自己也这么做，否则平均耗时会失真）。没有交互来源时——
测试、批量脚本、`--state` 直接导入——写 0，与 Anki 对「没记时间」的处理一致。

### 关掉进度或历史

- `--no-progress`：完全不读 `data/state`，全部导出为新卡。
- `--no-history`：不读 `data/history`，只用状态补最后一条（仅在想瘦身时用）。
- `--history <目录>`：历史不在默认的兄弟目录时显式指定。

## 去重与重复导入

`guid = sha1(词头 + 义项 + 题型)` 前 10 位，note id 与 card id 同样由稳定哈希派生：

- 同一词条重复导出 → guid 相同，Anki 视为**同一张卡更新**，不产生副本。
- 批量导出时若同一词条出现两次，`buildApkg` 会先按 guid 去重。

注意：**重复导入会覆盖复习进度**。Anki 更新卡片内容时不会保留旧的调度状态，
所以带 `--state` 重新导入之前，确认这就是你想要的（通常是「以本地为准」）。

## 实现说明

- `.apkg` = ZIP + SQLite，用 `node:sqlite`（Node ≥ 22.13 无需 flag）生成。
- 使用 legacy schema（`col.ver = 11`）且不写 `meta` 文件：Anki 会自动升级到最新格式，
  兼容性最好，与 genanki 的做法一致。
- ZIP 由 `src/anki/zip.js` 自行实现（deflate + CRC32），便于测试与调试。

## 独立校验

不想信任自家代码时，用 Python 标准库复核：

```bash
python tools/verify_apkg.py bargain.apkg
```

会检查：ZIP 完整性、SQLite `integrity_check`、表结构、`col.ver`、每个模型的
字段数/`sortf`/`req` 下标、`media` 清单与编号条目一一对应（且没有把文件名当条目名）、
`cards` 状态与 `type/queue/ivl/left/data` 自洽、`revlog` 的 `ease`/`type`/`ivl`/`factor`
与 `factor` 合法区间、revlog 外键、guid 唯一、revlog 主键唯一。

## 已知限制

- **不下载在线音频**：`audio` 里写 URL 会被跳过并告警。
- **没有 `data/history` 时只剩最后一条**：从旧版本升级、或手工删掉历史目录时，
  `revlog` 只能补一条（还得状态里有 `lastGrade`）。往前补历史没有意义——
  编不出来的就是编不出来。
- **`ivl` 由 `due − lastReview` 反推**：`cards` 的状态里不单独存间隔；
  若 `due` 被手工改过，间隔会跟着变。`revlog` 不受影响（它用历史里的真值）。
- **状态退化补录时 `time` 为 0**：耗时不进状态文件（那是历史的职责），
  所以「只有 `data/state` 没有 `data/history`」时补出的那一条只能写 0。
