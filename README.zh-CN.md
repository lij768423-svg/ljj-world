# ljj.world

[访问官网](https://ljj.world/) · [快速开始](#快速开始) · [源码导览](#源码导览) · [English](README.md)

一个用 React 和 TypeScript 构建的交互式个人作品集。沿着 DNA 双螺旋翻看项目，从一块显卡找到它运行的服务，或拖动两排弧形相册浏览桌搭。

[![从显卡进入 Agent Console，切换深浅主题，再从项目螺旋打开行记和相关文章](docs/assets/tour.webp)](https://ljj.world/systems)

*Chrome 桌面端实录，约 15 秒。[拆解服务器](https://ljj.world/systems) · [浏览项目](https://ljj.world/projects)*

## 快速开始

准备 Git、**Node.js 22.12 或更高的 22.x 版本**和 npm。仓库内已有运行所需的内容和素材，无需 API Key、`.env` 文件、数据库或家用服务器访问权限。

**1. 获取源码**

```bash
git clone https://github.com/lij768423-svg/ljj-world.git
cd ljj-world
```

**2. 按锁文件安装依赖**

```bash
npm ci
```

**3. 启动仅本机可访问的开发服务**

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

打开 [127.0.0.1:5173](http://127.0.0.1:5173/)。如果 5173 已被占用，请同时更改命令和网址中的端口。

**在桌面端复现演示。** 进入[服务器](http://127.0.0.1:5173/systems)，选择 **GPU / AI → Agent Console**。切换深浅主题后，按一次 **Esc** 返回显卡，再按一次回到整机。接着进入[项目](http://127.0.0.1:5173/projects)，打开**行记**，点击[相关文章](http://127.0.0.1:5173/blog/pluggable-city-travel-agent)。

## 四个值得体验的交互

| [项目](https://ljj.world/projects) | [服务器](https://ljj.world/systems) |
| --- | --- |
| [![双螺旋上的十二张项目卡片](docs/assets/projects.webp)](docs/assets/projects.webp) | [![深色模式下的 Agent Console 与服务标注](docs/assets/agent-console.webp)](docs/assets/agent-console.webp) |
| 12 张卡片跟随 Three.js 双螺旋移动，选中一张就能原地展开项目纸片。手机上从网格打开同一张纸片。 | 5 个模块对应 25 个服务与硬件详情。机器参数来自[带日期的快照](src/data/serverSnapshot.json)，浏览时无需连接实际服务器。 |
| **[桌搭](https://ljj.world/desk)** | **[博客](https://ljj.world/blog)** |
| [![家中与寝室的两组弧形桌搭相册](docs/assets/desk.webp)](docs/assets/desk.webp) | [![文章封面叠放在滚动目录旁边](docs/assets/blog.webp)](docs/assets/blog.webp) |
| 拖动任一条弧线，或聚焦后按方向键。打开照片后，可以全屏浏览同组的其他照片。 | 滚动桌面端文章列表，封面会跟随当前选择。翻到一半反向滚动，封面也会随之折返。点击居中的标题阅读全文。 |

## 实现方式

浏览器负责渲染交互场景。构建脚本复用同一份路由和内容，为每个页面生成中英文 HTML 入口。部署只需要 `dist/`。

```mermaid
flowchart LR
  Content["Projects · Posts · Snapshot"] --> App["React 19 + Wouter"]
  Locale["Language and URL"] --> App
  App --> Scenes["Lazy-loaded scenes"]
  App --> Routes["SEO route metadata"]
  Locale --> Routes
  Routes --> SEO["generate-seo.mjs"]
  Vite["Vite 8"] -->|HTML and manifest| SEO
  Scenes --> Vite
  SEO --> Output["Localized HTML · RSS · Sitemap"]
```

- **硬件动画。** [AssemblyMotion](src/components/AssemblyMotion.tsx) 在浏览器的同一条时间轴上组合预渲染部件。[风扇绘制](src/lib/rotors.ts) 可以交给 Worker 和 OffscreenCanvas，也能回退到主线程。开启减少动态效果、省流量模式或使用 2G 网络时，会跳过[动画图层预取](src/lib/assemblyStage.ts)。
- **阅读与导航。** [文章滚轮](src/components/BlogWheel.tsx)与[封面叠页](src/components/BlogCoverStack.tsx)共用[弹簧动画驱动的选中位置](src/components/blogDeck.ts)。[项目纸片](src/components/ProjectPaper.tsx)通过文章标识关联博客。
- **语言。** `/en/` 前缀指定英文。无前缀时优先读取已保存的语言，再参考浏览器语言。可以在顶栏切换语言，保留当前页面。

## 源码导览

| 想修改的内容 | 从这里开始 |
| --- | --- |
| 项目标题、标签、封面与链接 | [App.tsx 的 `projects`](src/App.tsx) · [项目页](src/pages/ProjectPages.tsx) · [双螺旋](src/components/ProjectHelix.tsx) |
| 服务说明与硬件参数 | [服务器页](src/pages/SystemsPage.tsx) · [整机拆解](src/components/ServerExplodedStory.tsx) · [快照格式化](src/data/server.ts) |
| 桌搭相册与个人介绍 | [桌搭页](src/pages/DeskArchivePage.tsx) · [OGL 画廊](src/components/CircularGallery.tsx) · [关于页](src/pages/AboutPage.tsx) |
| 文章与翻译 | [文章数据](src/blog.ts) · [翻译映射](src/i18n/portfolioTranslations.ts) · [语言路由](src/i18n/languageRouting.ts) |
| 页面标题、规范网址和订阅源 | [SEO 路由](src/seo/routes.ts) · [构建脚本](scripts/generate-seo.mjs) |
| 布局、动效与主题切换 | [样式](src/styles.css) · [动效](src/effects.css) · [主题过渡](src/lib/themeTransition.ts) |

**试改一个项目。** 在 `projects` 中搜索 `id: "travel-agent"`。它的 `article` 对应 `blogPosts` 中的 `slug`。更换文章时要让两者保持一致，并更新两种语言。新增文章或改标题后，重新生成[分享卡片](scripts/generate-share-cards.mjs)。构建时会检查卡片是否存在。

<details>
<summary>可选工具与配置</summary>

- [`.env.example`](.env.example) 列出可选截图来源。[采集脚本](scripts/capture-project-assets.mjs)从进程环境读取参数。只使用有权访问的来源，公开前检查画面是否包含隐私信息。
- [翻译工具](scripts/generate-portfolio-translations.mjs)会向外部翻译服务发送文字。运行前检查原文，发布前审阅生成的译文。
- [快照工具](scripts/snapshot-server.mjs)会读取配置的机器。本地开发直接使用仓库已有的快照即可。
- [GitHub 快照工具](scripts/snapshot-github.mjs)通过已登录的 `gh` 命令行为[开源动态页](https://ljj.world/open-source)采集数据，只读公开内容。换账号时设置 `GITHUB_USER`。

</details>

## 开发与部署

在仓库根目录运行以下检查。[CI](.github/workflows/ci.yml) 也会运行 Python 部署测试。Playwright 自行启动开发服务器，请留出 **4186** 端口。

```bash
npx playwright install chromium
python3 -m unittest discover -s tests -p 'test_*.py'
npm run typecheck
npm run build
npm run test:e2e
```

已有 Chromium 时可在终端设置 `PLAYWRIGHT_CHROMIUM_PATH` 指向可执行文件。预览生产构建时，运行以下命令并打开 [127.0.0.1:4173](http://127.0.0.1:4173/)。

```bash
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

当前版本共有 7 个栏目和 7 篇文章，生成 **28 个中英文页面入口**，另有两个 404 页面、24 个旧项目地址跳转、[站点地图](https://ljj.world/sitemap.xml)和 [RSS](https://ljj.world/rss.xml)。静态托管应优先返回各路由自己的 `index.html`，未知路径返回 HTTP 404。可参考 [Caddy 示例](deploy/caddy/portfolio.caddy.example)。

> **仅供维护者使用。** [发布流程](deploy/RELEASE.md)会刷新服务器和 GitHub 快照、部署网站、通知 IndexNow 并推送 Git。派生站点替换站点域名、个人信息和素材后，可直接使用自己的静态托管服务。

## 贡献与许可

[报告问题](https://github.com/lij768423-svg/ljj-world/issues)时请附上页面路径、浏览器、视口尺寸和复现步骤。提交改动请参考[贡献指南](CONTRIBUTING.md)，涉及隐私或安全的问题请按[安全说明](SECURITY.md)私下报告。

代码和文档使用 [MIT 许可证](LICENSE)。照片、截图、录屏、插画、标志及身份相关内容适用[单独的素材条款](ASSET_LICENSE.md)。复用前请查看[第三方声明](THIRD_PARTY_NOTICES.md)。
