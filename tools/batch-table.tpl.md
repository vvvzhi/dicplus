# 批次维度索引（生成文件，请勿手改）

本表由 `node tools/gen-batch-table.js` 从 `tools/manifest.json` 与各词表生成。
新增批次时只登记 manifest 并写好词表，重新生成即可；`check-manifest` 会校验
manifest 里的 `dimensions` 与词表实际维度一致。

| 批次 | 词表 | 词数 | 维度 |
|---|---|---:|---|
{{ROWS}}

合计：{{COUNT}} 份词表 / {{WORDS}} 词。
