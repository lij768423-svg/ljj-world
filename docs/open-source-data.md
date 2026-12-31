# 开源贡献页的数据

`/open-source`、`/about` 和 `/resume` 上的 PR 数、仓库数和 star 数都来自同一份快照，页面里没有手写的数字。

## 从哪来，多久更新

- `scripts/snapshot-github.mjs` 用已登录的 `gh` 只读查询 GitHub，找出 lij768423-svg 在别人公开仓库里的 PR，写成
  `src/data/githubSnapshot.json`。发版时会刷新一次，并打进页面和静态 HTML。
- `scripts/publish-github-data.mjs` 每天太平洋冬令时 04:40（12:40 UTC）在 home-serve 上跑一次，只替换线上的
  `/data/github.json`，不重新构建。浏览器打开页面时读这个文件，读到就整页换成新数据。
- 页面右上角是快照里的 `updatedAt`，按访客的时区显示，也就是真正读 GitHub 的时间。超过 3 天没更新会直接写出来。
- 不运行 JavaScript 的读者（部分爬虫、`curl`）看到的是发版时的静态 HTML，日期和数字都停在那次发版。它们来自同一份
  快照，彼此一致，只是比浏览器里的旧。
- 其他页面要用汇总数字，取 `useGitHub().totals`（`src/data/github.ts`）：`pulls`、`merged`、`takenIn`、
  `repositories`、`ownStars`、`lately`（近 30 天的 PR 数和仓库数）。

用过的现成方案：分页、登录和重试交给 GitHub CLI。常见的贡献卡片和 Action 只认 merged，处理不了「收下代码后关闭」，
所以没有换掉已有脚本。

## 怎么算被采用

1. GitHub 显示 merged 的，自动上页面。
2. 维护者收下代码后关闭的，GitHub 只显示 closed。脚本会找证据：维护者的留言、列出这个 PR 的版本说明、默认分支上引用它的
   提交。找到的只列为待确认，不上页面。
3. 自己的仓库、私有仓库不算，私有仓库的名字也不会进文件和日志。

确认或否决都改 `src/data/closedPulls.json`：

- 看待确认清单：`npm run snapshot:github -- --dry-run`。每条后面有一行 `to count it: {...}`，核对过就把它贴进 `accepted`。
- 不算的写进 `declined`，例如 `{"pull": "owner/repo#12", "reason": "维护者重写了"}`，以后不再提示。
- 提交后，home-serve 上的仓库要拉到这次提交，下一次每日刷新才会生效。

## 「随哪个版本发布」

- 合并的 PR：在合并之后的正式版本里，找第一个标签包含合并提交的（`includedIn`）。最多看 12 个版本；没有发布版本或比较不了就留空。
- 收下后关闭的 PR：版本写在 `closedPulls.json` 里。脚本只在版本说明列出了这个 PR 时才建议版本号。

## 失败怎么办

下面任何一种情况，脚本都报错退出，保留原来的文件，Kuma 会报警；页面继续显示上次的数据和它的时间：

- GitHub 连不上、限流，或返回缺页、重复、部分结果（每日任务会重试 3 次）。
- 已在页面上的 PR 从结果里消失，或自己仓库的 star 掉了三成以上。确认是真的，再加 `--allow-removals` 跑一次。
- `closedPulls.json` 写错，或里面确认过的 PR 在 GitHub 上查不到。

线上文件缺失或损坏时，浏览器用发版时打包的快照。唯一允许自动下架的，是关闭了、又没在 `closedPulls.json` 里确认的 PR，日志会写明。

## 上线时要改什么

- 先定下待确认的 PR，写进 `closedPulls.json`。旧脚本会自动把符合证据的关闭 PR 加上线；新脚本上线后，没确认的会被撤下。
- 合并到 `main`，在 home-serve 的 `~/personal-portfolio` 拉取，然后照常 `npm run release`。crontab 那一行不用改。
- 上线后手动跑一次 `npm run publish:github -- --dry-run`，看末行的数量和待确认条数。
