# Anki 导出

把 `*.cards.json` 变成可直接导入 Anki 的 `.apkg`（含牌组、卡片模板、CSS）。

## 用法

```bash
# 单个词条（cards 文件默认按 .entry.json → .cards.json 推断）
node src/cli.js export examples/bargain.entry.json -o bargain.apkg --inspect

# 或走 npm 脚本
npm run export

# 自定义牌组名
node src/cli.js export examples/bargain.entry.json --deck "雅思核心词" -o ielts.apkg
```

`--inspect` 会在导出后回读 `.apkg`，打印表结构、note/card 数量与卡片内容，用于肉眼确认。

导入 Anki：`文件 → 导入 → 选择 .apkg`。词条会出现在牌组「DicPlus · 英汉记忆词典」下。

## 卡片结构

一个模型「DicPlus 记忆卡」，9 个字段、1 个模板：

| # | 字段 | 内容 |
|---|---|---|
| 0 | `FrontWord` | 词头（**始终存**，用于排序与查重） |
| 1 | `Phonetic` | 英式音标 |
| 2 | `Prompt` | 题目 |
| 3 | `Answer` | 答案 |
| 4 | `Detail` | 释义 + 例句 + 搭配 + 首条易错点 |
| 5 | `Distractors` | 干扰项及「为什么错」 |
| 6 | `Grading` | 评分要点 |
| 7 | `Source` | 来源标识（词头/义项/题型） |
| 8 | `ShowWord` | 空 = 不显示词头；`1` = 显示 |

**为什么有 `ShowWord` 这个额外字段？**

主动回忆卡的词头就是答案，正面不能露出来。但如果把 `FrontWord` 留空，
`sfld`（排序字段）和 `csum` 就与模型声明的 `sortf` 不一致，Anki 会按空值排序，
重复导入也无法正确识别同一张卡。所以 `FrontWord` 始终存词头，
由 `ShowWord` 控制模板是否渲染它——排序正确，正面又不泄漏答案。

## 模板行为

- **正面**：`ShowWord` 非空时才渲染「词头 + 音标」，然后显示题目。
- **背面**：答案（大字、绿色）→ 释义例句 → 干扰项（黄色左边框，逐条给「为什么错」）→ 评分要点。

配套 CSS 含 `.nightMode` 适配，深浅色都不刺眼。

## 题型与标签

| 题型 | 正面显示词头 | 标签 |
|---|---|---|
| `recall` 主动回忆 | 否 | `dp::recall` |
| `collocation` 搭配填空 | 是 | `dp::collocation` |
| `production` 产出造句 | 是 | `dp::production` |

所有卡片额外带 `DicPlus` 与 `dp::cefr-<等级>` 标签，便于按难度筛选。

## 去重与重复导入

`guid = sha1(词头 + 义项 + 题型)` 前 10 位，note id 与 card id 同样由稳定哈希派生：

- 同一词条重复导出 → guid 相同，Anki 视为**同一张卡更新**，不产生副本。
- 批量导出时若同一词条出现两次，`buildApkg` 会先按 guid 去重。

## 实现说明

- `.apkg` = ZIP + SQLite，用 `node:sqlite`（Node ≥ 22.5，无需 npm 依赖）生成。
- 使用 legacy schema（`col.ver = 11`）且不写 `meta` 文件：Anki 会自动升级到最新格式，
  兼容性最好，与 genanki 的做法一致。
- ZIP 由 `src/anki/zip.js` 自行实现（deflate + CRC32），便于测试与调试。
- 新卡 `type=0 / queue=0 / due=1,2,3…`，导入后按顺序进入学习队列，调度交给 Anki 自带的 FSRS。

## 独立校验

不想信任自家代码时，用 Python 标准库复核：

```bash
python tools/verify_apkg.py bargain.apkg
```

会检查 ZIP 完整性、SQLite integrity_check、表结构、版本号、字段数、csum 非零、guid 唯一。

## 已知限制

- 不含音频：`entry.phonetics.audio` 目前未打进 `media`。要加需写 `media` 清单 + 映射 JSON。
- 不导入既有复习进度：`srs_seed` 未映射到 Anki 的调度；需要的话可写 `revlog` 记录。
- 单模板模型：三种题型共用一套模板，靠 `ShowWord` 区分。若想各自独立的模板，
  需拆成 3 个模板并调整 `req`。
