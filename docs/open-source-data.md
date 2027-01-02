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

## 别人的仓库改名

GitHub 给每个仓库一个不变的编号，快照的 `repositories` 里记作 `id`。判断是不是同一个 PR，看的是「仓库编号 + PR 编号」，不看网址。

- 改名后自动沿用新名字和新网址，不算丢失，日志里有一行 `renamed: 旧名 is now 新名`。
- 旧快照没有编号时，用旧名去问 GitHub 现在指向哪个仓库，再和这次抓到的编号对。
- 下面几种不算改名，仍然停下报错：仓库删了或转为私有、改名后的仓库里少了某个 PR、旧名已经被另一个仓库占用。问不到结果（断网、限流）也停下，不猜。
- `closedPulls.json` 写旧名或新名都认，同一个 PR 两个名字各写一次会报错。看到改名后最好换成新名：旧名以后可能被别人占用，那时会报错。
- 2027 年以前发的版本按名字计数，读到新名字会把简历上那一项显示成 0。它们的 `/data/github.json` 没有编号，每日刷新碰到
  「没有编号又有改名」就不替换，提示先发版（`Release the site first`）。回滚到这种旧版时也一样。
- 简历上各项目的采用数按编号取（`src/data/resume.ts` 里的 `accepted`），改名后不会变。文字里的项目名是手写的，要自己改。
  数据里找不到某个项目时，用发版时的数；发版数据里也没有，构建就会失败，不会显示 0。

## 已归档、搬到别处的项目

开源页上「已归档，开发移到 Tundra」这句话由两部分决定，缺一个都不显示：

- 有没有归档：刷新脚本每次从 GitHub 读，写进快照 `repositories` 的 `archived`。对方取消归档，下次刷新后这句话自动消失。
- 移到哪里：GitHub 没有这个字段，手写在 `src/data/github.ts` 的 `movedTo`，按仓库编号对应。每日刷新不会改它。

加一条：用 `gh api repos/owner/repo --jq '.id, .archived'` 查出旧仓库的编号，确认已归档，在 `movedTo` 里加一行 `[编号, "新项目名"]`，
然后发版。新项目的名字是手写的，它改名时要自己改。两个仓库的 star 和 PR 仍然各算各的。

没有 `archived` 的旧数据文件照常能读，只是不显示这句话，等下一次刷新。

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
