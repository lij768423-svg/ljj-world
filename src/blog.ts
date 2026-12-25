import { optimizedCovers } from "./assets/optimizedCovers";

/**
 * Rich blocks inside a section. Code is shown verbatim and never translated, so keep comments
 * in it ASCII; list items, captions and alt text go through the translation table like prose.
 */
export type BlogBlock =
  | { type: "code"; language: string; code: string; caption?: string }
  | { type: "list"; ordered?: boolean; items: string[] }
  | { type: "figure"; src: string; alt: string; width: number; height: number; caption?: string };

/** A plain string is a paragraph. */
export type BlogContent = string | BlogBlock;

export type BlogSection = {
  anchor?: string;
  title: string;
  content: BlogContent[];
};

/** Every piece of readable prose in a section (paragraphs, list items, captions, alt text). */
export function blogSectionText(section: BlogSection): string[] {
  return section.content.flatMap((block) => {
    if (typeof block === "string") return [block];
    if (block.type === "list") return block.items;
    if (block.type === "figure") return [block.alt, ...(block.caption ? [block.caption] : [])];
    return block.caption ? [block.caption] : [];
  });
}

export type BlogPost = {
  slug: string;
  title: string;
  category: string;
  date: string;
  readingTime: string;
  excerpt: string;
  image: string;
  srcSet?: string;
  imageAlt: string;
  imagePosition?: string;
  intro: string;
  sections: BlogSection[];
};

export const blogPosts: BlogPost[] = [
  {
    slug: "shared-memory-with-hindsight",
    title: "用 Hindsight 让 AI 助手共用记忆",
    category: "自建基础设施",
    date: "2026.12.25",
    readingTime: "7 分钟阅读",
    excerpt: "Claude Code、Codex 和 ChatGPT 各记各的，我在家里的服务器上跑了一个 Hindsight 给它们共用。这里记的是一篇记忆怎么写才搜得到，怎么问才不漏，过时了怎么发现。",
    image: "/assets/project-covers/hindsight-memory.webp",
    imageAlt: "陶灰色卡片目录柜的概念封面，右边的抽屉拉开，一张砖红色卡片略高出其他卡片",
    imagePosition: "center",
    intro: "我平时换着用 Claude Code、Codex 和 ChatGPT，它们的记忆互相看不到。机器上改了一处配置，只有当时干活的那个助手知道，换一个就得重新交代。从今年十月起，我在家里的服务器上跑 Hindsight，陆续把它们接到同一份记忆上。它是 MIT 许可的开源项目，安装和接口看官方文档就够，这篇只写用了两个多月以后留下来的做法，以及中间做错过什么。下面的脚本和改写大多由 Claude Code 动手，我提要求、做决定。",
    sections: [
      {
        anchor: "记忆库只收结论",
        title: "记忆库只收结论，过程留在日志里",
        content: [
          "Hindsight 的主要操作有三个：retain 写入，recall 检索，reflect 根据记忆生成回答。每个记忆库都有一个 MCP 地址，支持 MCP 的客户端都能接。下面只说前两个。",
          "我这边跑着应用本体和一个带 pgvector 的 Postgres，嵌入和重排用的是小模型，在 CPU 上算。另外接了一个本地大模型，写入时用它从正文里抽出实体和日期，reflect 也要用到它。检索不经过它，所以这个模型停着的时候照样能查，要写的内容等它回来再写。",
          "库按用途分：一个放机器和项目的现状、规则和待办，一个放我的偏好和跨项目的习惯，被取代的旧原文搬进单独的归档库。哪天跑了什么命令、试了几次，这些留在服务器的维护日志里。偏好有没有变，要我确认过才改。",
        ],
      },
      {
        anchor: "一个主题只留一篇",
        title: "一个主题一篇，变了就整篇重写",
        content: [
          "一开始我把它当日志写，一件事一篇，ID 带日期，情况变了就在文末追加一段更正。问题是旧说法还留在正文里，检索时会先命中旧的那句。",
          "现在一个主题只有一篇，ID 固定，不带日期，结尾写明类型：status 是现状，rules 是规则，lessons 是教训，decisions 是决定，todo 是待办。情况变了，就把整篇改好，用同一个 ID 再写一次。新内容处理好、写进去的时候，Hindsight 会把这个 ID 的旧版本换掉，由旧内容生成的记忆也一起换掉。如果漏了 document_id，它会分配一个随机 UUID，下次就没法按 ID 覆盖。",
          "11 月 10 日我按这个办法改了一轮：52 篇旧记录搬进归档库，换上 18 篇固定 ID 的短文档。拿 28 个真实查询前后各跑一遍，正确文档排在第 1 的从 17 个变成 23 个，进前 3 的从 22 个变成 27 个，机器和项目那个库的平均检索时间从 7.67 秒降到 4.24 秒。补关键词之前是 22 个和 25 个，补完才到 23 个和 27 个，所以这不算盲测。耗时也受负载影响，后来一般在 5 到 6 秒。",
        ],
      },
      {
        anchor: "关键词写进第一行",
        title: "关键词写进第一行，靠后的内容很难搜到",
        content: [
          "我用的多语言嵌入模型只读每块文本开头的 128 个 token，大约 230 个汉字；重排模型大约能看到 900 个汉字。更靠后的内容很难排到前面。所以每篇的第一句要把以后会拿来搜的词写全：中文叫法、英文名、在哪台机器上、哪天核对的。现状文档控制在 800 字以内，其他文档尽量不超过 900 字；非写长不可的，每隔 900 字左右重新带一遍主题词。",
          {
            type: "code",
            language: "text",
            caption: "现状文档的骨架，内容是虚构的",
            code: "document_id: balcony-sensor-status\ntags: scope:home, topic:balcony-sensor, kind:status\n\nBalcony sensor (balcony-sensor, temperature logger, hallway hub), checked 2026-01-15.\n\n- Reads every 10 minutes and keeps 90 days of data.\n- Last calibrated 2026-01-10 against a glass thermometer.\n- Battery level: see the device page, not copied here.\n- Open: readings drift in direct sun, shade not installed yet.\n\nmetadata\n  sources: device page, maintenance log 2026-01-10\n  verified: 2026-01-15, compared the live value with the log\n  written_by: which assistant, on which machine",
          },
          "版本号、余量这类会变的数字，要写清是哪天核对的；一条命令或一个文件就能查到的，只写去哪里查。最后三项元数据记的是依据、核对到什么程度和谁写的，以后核对时从这里开始。",
          "我也试过不改文档，只改切块：在实验库里把每块从 4096 字缩到 512 字，重切了 157 篇，命中反而下降，就没有用到正式库。",
        ],
      },
      {
        anchor: "先检查问法",
        title: "搜不到的时候，先检查问法",
        content: [
          "明明写过却搜不到，我先看是不是问法出了问题。现在固定守这几条：",
          {
            type: "list",
            items: [
              "max_tokens 用默认的 4096，再省也不低于 2000。剩余额度装不下的结果会被整条跳过，换成排在后面、更短的，返回里不会提醒",
              "用关键词加专有名词，少写整句。一秒内就返回空结果，是整句没过相似度门槛，拆成几个词再问",
              "一次只发一个 recall。同时发几个会争用重排模型，单次从 6 秒左右拖到 20 秒以上",
              "要全文就按 ID 取文档，不拿检索到的片段去拼",
            ],
          },
          {
            type: "code",
            language: "text",
            caption: "MCP 工具的查和写，示意",
            code: "# read: names and keywords, default token budget\nrecall(query=\"balcony-sensor calibration date\", max_tokens=4096)\nget_document(document_id=\"balcony-sensor-status\")\n\n# write: same ID, whole text, all tags and metadata, then read it back\nsync_retain(document_id=\"balcony-sensor-status\", content=FULL_TEXT, tags=ALL_TAGS, metadata=METADATA)\nget_document(document_id=\"balcony-sensor-status\")",
          },
          "写法和问法有没有改好，我从 12 月 23 日起用 68 个固定问题来量。每题标好哪几篇算对，命中任意一篇就行，以后大改前后各跑一遍，一遍五六分钟。这次整理完，排在第 1 的还是 52 题，进前 5 的从 62 题到 64 题，完全找不到的从 6 题降到 4 题。看完这轮结果，我又给其中两题对应的文档补了首行，再跑是 54、65 和 2。补过的两题不能算独立证据。",
        ],
      },
      {
        anchor: "抽查结论只当线索",
        title: "每天抽查过时内容，结论只当线索",
        content: [
          "写的时候没错的内容，机器一改就可能不对了。服务器上有个脚本每天早上跑一次，对记忆库只读：先检查全部文档的长度、标签和随机 ID，再挑 15 篇交给 Codex，对照维护日志和现场状态，判断仍然有效、部分过时、过时、已被取代，还是查不到依据。大约两三周轮完一遍。它只出报告，不改记忆。",
          "这些判断不能直接照着改。11 月试跑时，有一篇现状文档，默认的模型挑出了没更正的旧说法，换两个更强的模型再跑，却都判有效，原因是提示词里写了“快照不算过时”。后来提示词写明现状文档必须描述现在，文末的更正也要逐条核对，其中一个更强的模型再跑，才判成部分过时。12 月 23 日整理时，我把当天新写和改写的 84 篇又交给 Codex 核了一遍：65 篇有效，1 篇部分过时，18 篇查不到依据，大多是因为写的是别的机器上的事，在服务器上看不到。",
          "收到报告以后，先回日志、配置和仓库里逐条核实，查实了再改，而且整篇一起看，没被点名的旧说法可能就在同一篇里。写之前导出旧版，写完读回来比对，改错了可以退回去。压缩旧文时还容易把限定条件一起删掉，有一篇就是这样改错的，复核时才发现。",
        ],
      },
      {
        anchor: "抽查也会坏",
        title: "抽查会坏，写好的规矩也会过时",
        content: [
          "12 月 5 日到 21 日这 17 天，每日抽查只核成了 5 天。其余的日子，有的是上游模型调用失败或超时，有的是输出解析不了，还有一天机器正好死机。推送只说检查失败，没写原因，这件事就一直拖着没处理。现在脚本会先用一句短问题试探模型，不通就不跑整批；脚本跑了但没核成时，推送标题会直接写明，并带上连续第几天和原因。",
          "写入偶尔也会失败。12 月 6 日到 22 日，本地模型做了 295 次抽取，有 4 次返回的 JSON 不合法，其中 3 次是重复键，那几次写入就失败了，重写一次一般就好。客户端报超时的时候要先读回来看，服务端可能已经写完了。",
          "写记忆的规矩自己也会过时。12 月 23 日整理时，我还改了七份给助手看的规则文件，其中几份还留着“追加”这类旧写法。现在完整的规则只写在一页里，别的文件只写要点，再指到那一页。",
          "Hindsight 管存和找，一句话对不对，它不知道。机器状态可以回现场核对，别的机器上的事要到那台机器上查，偏好只能由我确认。项目在 https://github.com/hindsightai/hindsight 。以前的 vectorize-io 地址会跳转过去。",
        ],
      },
    ],
  },
  {
    slug: "spa-crawlable-pages",
    title: "给纯 SPA 补上可被抓取的页面",
    category: "独立开发",
    date: "2026.10.25",
    readingTime: "6 分钟阅读",
    excerpt: "这个站所有路由共用一份 HTML，搜索引擎和分享卡片看到的都是首页。我没有改成服务端渲染，而是在构建后为每个路由生成自己的入口，再把 404、sitemap 和 RSS 一起补齐。",
    image: "/assets/project-covers/writing-studio.webp",
    imageAlt: "层叠纸页的概念封面",
    imagePosition: "center",
    intro: "这个作品集是一个 React 单页应用，内容都在仓库里，没有后端。它的代价是：无论访问哪条路由，服务器返回的都是同一份 index.html，标题、描述和分享图全是首页的，不存在的路径也返回 200。查了一下收录情况，Google 只收了六个页面且标题是英文版，Bing 一条没有，百度被 Cloudflare 托管的 robots 挡在外面。这篇记录我怎么在不引入服务端渲染的前提下，让每个页面在被抓取时看起来是它自己。",
    sections: [
      {
        anchor: "先想清楚缺的是什么",
        title: "缺的不是渲染，是每个页面自己的元信息",
        content: [
          "文章正文和项目介绍都在 JavaScript 里，Google 能执行脚本后读到，所以首页、项目索引这些页面本来就能被收录。真正缺的是三样东西：每条路由自己的 title、description、canonical 和 Open Graph 标签；一份告诉爬虫有哪些页面的 sitemap；以及不存在的路径应该返回 404 而不是首页。分享卡片的问题也在这里，微信和 Telegram 不会执行脚本，只看 HTML 里的标签。",
          "应用里其实早就有一份按路由查元信息的函数，页面切换时用它改 document.title。这意味着数据是现成的，缺的只是把同一份数据在构建时写进 HTML。于是方向就定了：不做服务端渲染，构建后为每条路由生成一份独立的 HTML 入口，壳子和脚本与首页完全相同，只有 head 里的标签不同。",
        ],
      },
      {
        anchor: "构建后生成而不是另写一份",
        title: "让生成脚本复用应用自己的数据",
        content: [
          "生成脚本跑在 vite build 之后。它通过 Vite 的 runnerImport 直接加载一个 TypeScript 的路由清单模块，这个模块引用应用里的元信息函数、项目列表和文章数据，所以路由、标题和描述只有一个来源，不会出现页面改了而 sitemap 没改的情况。唯一的坑是清单模块会连带引入组件，组件又引入样式表，Vite 的 CSS 管道在这种加载方式下会崩，解决办法是加一个前置插件，把样式表导入解析成空模块。",
          "输出是每条路由一个目录下的 index.html，加上带 noindex 的 404.html、sitemap.xml 和带全文的 rss.xml。文章页另外写入 BlogPosting 结构化数据和发布时间，首页保留原来的 Person 记录，其他页面把它去掉。生成后还有一个检查：每份路由 HTML 里的 script 标签必须和首页一字不差，保证它们启动的是同一个应用。",
          {
            type: "code",
            language: "text",
            caption: "构建产物：每条路由一个目录，壳子和脚本完全相同",
            code: "dist/\n├── index.html\n├── 404.html\n├── sitemap.xml\n├── rss.xml\n├── about/index.html\n├── projects/\n│   ├── index.html\n│   └── travel-agent/index.html\n└── blog/\n    ├── index.html\n    └── spa-crawlable-pages/index.html",
          },
        ],
      },
      {
        anchor: "静态主机要配合",
        title: "文件生成了，主机还得知道先找谁",
        content: [
          "有了 blog/某篇文章/index.html，主机的回退规则就不能再是“找不到就给 index.html”。Caddy 的 try_files 改成先试路径本身，再试路径下的 index.html；两者都没有时触发 404，由 handle_errors 把 404.html 作为响应体送出，状态码保持 404。线上跑的 Caddy 版本比较老，所以没有用 file_server 自带的状态码参数，这种写法在旧版本上也能用。",
          {
            type: "code",
            language: "caddy",
            caption: "已知路由返回自己的 HTML，未知路径返回 404",
            code: "handle {\n  root * /srv/portfolio/current\n  @missing not file {path} {path}/index.html\n  handle @missing {\n    @has404 file /404.html\n    handle @has404 {\n      error 404\n    }\n    # releases without 404.html keep the old SPA fallback\n    rewrite * /index.html\n  }\n  try_files {path} {path}/index.html\n  file_server\n}\nhandle_errors {\n  @notFound expression {err.status_code} == 404\n  handle @notFound {\n    root * /srv/portfolio/current\n    rewrite * /404.html\n    file_server\n  }\n  respond \"{err.status_text}\" {err.status_code}\n}",
          },
          "回滚也要考虑。旧版本的发布目录里没有 404.html 和各路由的目录，如果新规则遇到旧发布就全部 404，回滚会把站点打坏。所以规则里留了一层：404.html 不存在时退回原来的首页回退。本地 vite preview 也加了同样逻辑的中间件，这样不用上线就能验证“未知路径返回 404、已知路由返回自己的 HTML”。",
        ],
      },
      {
        anchor: "部署时逐条核对",
        title: "上线脚本把每条路由都核一遍",
        content: [
          "原来的部署脚本在切换软链接后会抓首页和几条路由，核对返回的 HTML 和 index.html 的哈希是否一致，这正是旧世界的假设。现在每条路由有自己的文件，核对改成逐条和对应文件比，任何一项失败就把软链接切回去：",
          {
            type: "list",
            ordered: true,
            items: [
              "首页、项目索引和每篇文章，和发布包里对应的 index.html 比哈希",
              "sitemap.xml、rss.xml 和 robots.txt 必须能访问",
              "一个随机路径必须返回 404，正文就是 404.html",
              "上一版的 JS 块仍能访问，还开着旧页面的访客不会白屏",
            ],
          },
          "第一次跑的时候，核对本身就抓到一个问题：带尾斜杠的文章地址在运行时查不到元信息，标题会变成“页面不存在”，canonical 也带着斜杠。修法很小，查元信息前先把尾斜杠去掉，但如果不是逐条核对，这个问题会一直留在线上。",
        ],
      },
      {
        anchor: "做完之后还剩什么",
        title: "可抓取不等于会被收录",
        content: [
          "生成的 HTML 是中文的，而界面默认语言是英文：爬虫执行脚本后看到的标题是英文，不执行脚本看到的是中文，这也是 Google 收录的标题全是英文的原因。两边统一是下一步，要么默认语言跟随浏览器，要么元信息随语言切换时一起写回。另外 Cloudflare 的托管 robots 默认屏蔽了 Baiduspider，这条要在面板里关掉，代码里改不了。",
          "sitemap 上线以后还要主动提交到 Google 和 Bing 的站长工具，否则只能等它们自己发现。动态路由必须能被枚举，这个站的项目和文章都是有限的列表，所以可以；如果内容来自数据库，这套做法就要换成按需渲染。最后，页面正文仍然由脚本渲染，这篇做的只是让每个页面在被抓取的那一刻有自己的身份，不是把站点变成静态文档。",
        ],
      },
    ],
  },
  {
    slug: "pluggable-city-travel-agent",
    title: "一套代码接入十座城市：行记的可插拔城市设计",
    category: "Agent 项目",
    date: "2026.10.25",
    readingTime: "6 分钟阅读",
    excerpt: "行记最早只会做杭州。把城市从代码里拆出去以后，接入一座新城市变成一条命令和九个步骤，剩下的交给门槛和人。",
    image: "/assets/project-covers/travel-agent.webp",
    imageAlt: "纸艺地图与黏土塔楼的旅行规划概念封面",
    imagePosition: "center",
    intro: "行记是我的毕业设计：大模型负责理解需求和选点，OR-Tools 负责排时间和路线，规则校验器负责兜底。第一版只做杭州，所有城市相关的东西都写在代码和数据表里。要接南京时才发现，真正的工作不是改规划逻辑，而是把“杭州”从代码里一点点抠出来。这篇记录现在的做法：程序只按配置运行，接入新城市由一条命令完成，通过评测门槛之后才允许启用。",
    sections: [
      {
        anchor: "城市不该写在代码里",
        title: "先把“杭州”从代码里抠出去",
        content: [
          "现在每座城市在注册表里是一个条目：编码、边界、默认起点、酒店区、夜游街、本地菜和品牌文案；每城还有自己的资产目录（景点审阅、停留参考、片区名）和数据目录（景点、餐厅、住宿表，模型标签，交通标定）。规划、调度、校验、导航和前端都只读当前城市的配置，代码里不再出现任何一座城市的名字。",
          "隔离比抽象更重要。每份行程绑定自己的城市和景点目录版本，景点编号只在本城目录内有效，不会串到别的城市。启用哪些城市由环境变量决定，不在列表里的城市历史行程仍可查看，但不能新建。这样切换城市时，错的那一处只会错在配置或数据上，而不是藏在某个条件分支里。",
        ],
      },
      {
        anchor: "一条命令九个步骤",
        title: "接入一座城市是一条流水线，不是一次手工活",
        content: [
          "接入脚本按固定顺序跑九步。每一步的结果写进一份接入记录，中断后重跑会跳过已完成的步骤，也可以只重跑某一步：",
          {
            type: "list",
            ordered: true,
            items: [
              "用高德行政区接口取编码和边界，起草城市配置",
              "下载 ChinaTravel Sandbox 里该城的景点、餐厅、住宿三张表",
              "用模型给景点打标签，生成停留时长参考",
              "推导默认起点、酒店区、夜游街和本地菜",
              "按距离分层采样 28 对地点实测路线，拟合这座城市的车程和车费",
              "片区自动聚类，由模型起草名字",
              "规则体检",
              "完整性检查",
              "跑评测",
            ],
          },
          {
            type: "code",
            language: "bash",
            caption: "先 dry-run 看预计调用次数，再正式跑",
            code: "cd backend\nuv run python scripts/onboard_city.py --name 苏州 --dry-run  # steps and expected API calls\nuv run python scripts/onboard_city.py --name 苏州            # run every step, resumable\nuv run python scripts/check_city.py --city suzhou           # integrity check on its own",
          },
          "外部调用是这条流水线的主要成本，所以先用 dry-run 打印预计次数再开跑：以苏州为例，接一座城市大约调用模型 130 次、高德 2300 次，其中评测这一步就占了高德的大头。推导规则都很朴素，例如默认起点选周边 3 公里内景点最多的那家住宿，酒店区取住宿店名括号里反复出现且位置集中的区域词；朴素的好处是出了问题能直接看出来。",
        ],
      },
      {
        anchor: "规则体检只做能确定的事",
        title: "体检只改能确定的，其余留给人",
        content: [
          "体检规则来自南京试点踩过的坑，只有三条会直接改数据：",
          {
            type: "list",
            items: [
              "坐标落在城市范围外的地点，暂停推荐",
              "原表停留时长不到模型典型值一半的，按模型区间调长，只加不减",
              "同时满足游乐园类型、门票不低于 150 元、典型时长不少于 5 小时、名字像乐园的，按整天游玩、园内用餐处理",
            ],
          },
          "偏长的时长、0 元门票的乐园和游船、可能要预约的校园、名称相近的疑似重复条目，都只列入待核清单。",
          "待核清单的结论由人填回一张表再合并，合并后不再重跑体检，免得结论被覆盖。我在文档里反复写同一句话：这些修正是项目估计，不等于人工或现场核验。自动化能做的是把需要人看的东西缩小到一张表，而不是替人下结论。",
        ],
      },
      {
        anchor: "过了门槛才算接入",
        title: "二十个画像是门槛，不是证明",
        content: [
          "评测用 20 个固定画像，覆盖不同片区、天数、交通方式、预算、节奏、同行人和兴趣组合，起点按住宿分布自动选。门槛很直接：20 个画像都没有报错，且至少 18 个满足约束；没过就停下，先看评估报告，脚本不会建议启用。过了门槛还有两样东西要人过目：模型起草的片区名，不顺眼直接改；以及上面那张待核清单。",
          "之后先在测试实例里启用，实际生成一份行程看一看，生产环境的启用需要人确认后再改配置重启。没有专属插画的城市自动用中性底纹，所以接入和画图是两件事，不会互相卡住。现在正在运行的实例开放了 10 座城市，首页上还有两座标着即将开放，它们的数据不在这个数据集里，要自备同格式的数据才能走同一条流水线。",
          {
            type: "figure",
            src: "/assets/travel-agent-1600.webp",
            width: 1600,
            height: 1000,
            alt: "行记首页截图，12 张城市卡片挂在一条双螺旋线的上下两侧，西安和厦门标着即将开放",
            caption: "行记的首页：12 座城市沿一条螺旋排开，其中 10 座已开放，西安和厦门标着即将开放。",
          },
        ],
      },
      {
        anchor: "这套流程的边界",
        title: "可插拔不等于什么城市都行",
        content: [
          "数据集只覆盖 10 座城市，其他城市要自己准备同格式的数据；本地菜的关键词表只内置了 8 座城市，没收录的退回到数据里最常见的菜系。AI 上网逐条核对票价、开放时间和预约要求不在自动流程里，南京做过两层，别的城市还没有。餐厅库扩充和城市专属插画也都列在后续工作里。",
          "最后还是那句话：通过程序校验，只代表满足系统已知的约束，不代表在真实世界里一定可行。可插拔解决的是“再接一座城市要改多少代码”这个问题，答案现在是零；它没有解决、也不打算假装解决的是数据本身是否正确。代码在 https://github.com/lij768423-svg/pluggable-city-travel-agent 。",
        ],
      },
    ],
  },
  {
    slug: "grok-register-panel",
    title: "Grok Register Panel：哪些失败值得重试",
    category: "开发者工具",
    date: "2026.08.07",
    readingTime: "4 分钟阅读",
    excerpt: "批次卡住以后，先看是网络、邮箱还是授权出了问题。这里记录面板里的失败分类、补录和几个安全限制。",
    ...optimizedCovers["grok-register-panel"],
    imageAlt: "Grok Register Panel 控制台界面封面",
    imagePosition: "center top",
    intro: "Grok Register Panel 基于 AaronL725/grok-register 扩展，上游已经有注册流程，我加的是批次控制、Live 面板和配套管理功能。这篇不列完整功能清单，只说一个贯穿这些改动的问题：任务失败以后，下一步该做什么？",
    sections: [
      {
        "anchor": "从一次性脚本到可操作面板",
        "title": "先把失败停在哪一步看清楚",
        content: [
          "一批任务里，有的还没拿到验证码，有的已经留下 SSO 记录，只差后续授权。把它们都算作“失败”，统计很省事，恢复却很麻烦。面板把运行状态和失败记录放在一起，方便判断哪些任务还在继续，哪些需要人处理。",
          "workers、批次数和“再跑 N”都可以调整，但加并发之前得先知道卡在哪里。邮箱接口没有响应时，多开几个浏览器不会让验证码更快到。"
        ]
      },
      {
        "anchor": "出口质量决定上限",
        "title": "网络错误和明确拒绝分开处理",
        content: [
          "启动前的出口检查会记录 IP 和 ASN；运行中，网络异常与服务端拒绝也分别记录。连接超时说明这次请求没走通，不能单凭它断定账号或者邮箱有问题。服务端明确拒绝后则应该停下，保留原因，不把拒绝当成普通超时一直重试。",
          "代理配置里可能带用户名和密码，所以面板接口只返回脱敏端点。注册、SSO 和 OAuth 使用同一出口，主要是避免授权过程中网络条件变化，让排查又多一个变量。"
        ]
      },
      {
        "anchor": "邮箱与域名也是资源池",
        "title": "收不到邮件，不等于域名被拒绝",
        content: [
          "项目接了多个邮箱后端。这里需要区分三件事：邮箱 API 本身报错、验证码暂时没到，以及对方明确不接受这个域名。前两项不能直接计入域名拒绝次数，否则邮箱服务抖一下，就可能误伤一批本来可用的地址。",
          "因此，域名状态只根据明确的拒绝信号更新。验证码超时保留为超时，留给后续检查，不替服务端猜原因。"
        ]
      },
      {
        "anchor": "风控要早停，失败要可补录",
        "title": "把已经完成的部分留下来",
        content: [
          "失败记录保留 SSO pending 和 accounts 文本，授权没有走完时，可以从这些记录继续补录。已有邮箱会跳过，成功一条就从待处理队列移除，避免下一轮又处理一遍。",
          "这套恢复入口的用途很有限：接着处理尚未完成的记录。它不保证服务端下一次会接受请求，也不应该拿来绕过对方的拒绝。"
        ]
      },
      {
        "anchor": "安全是面板的默认配置",
        "title": "停止按钮不能误杀别的任务",
        content: [
          "同一台机器上可能有好几个 Python 项目。停止任务时只匹配当前项目根目录下的进程，比按一个常见进程名全部结束要稳妥。写接口要求 MONITOR_TOKEN，绑定失败也不会自动改成监听所有网卡。",
          "原始日志尾默认关闭，账号和状态文件限制为文件所有者可读写。配置、账号文件和授权结果不放进开源仓库；截图时同样要检查这些内容有没有露出来。"
        ]
      },
      {
        "anchor": "我从这件事里带走的",
        "title": "代码与使用范围",
        content: [
          "代码在 https://github.com/lij768423-svg/grok-register-panel 。上游关系和部署说明都在 README 里。这里写的是我对任务管理和失败处理的改动，不是对上游注册能力的原创声明，也不承诺成功率。请只在获授权的环境中使用，并遵守相关服务条款。"
        ]
      }
    ],
  },
  {
    slug: "home-server-as-a-product",
    title: "家里那台服务器：入口、备份和更新",
    category: "自建基础设施",
    date: "2026.08.05",
    readingTime: "3 分钟阅读",
    excerpt: "装服务不难，难的是过一阵子还知道它的数据在哪、谁能访问、坏了怎么恢复。",
    image: "/assets/project-covers/home-lab.webp",
    imageAlt: "自建服务器与工具箱概念封面",
    imagePosition: "center top",
    intro: "家里的服务器放了照片、笔记和开发工具，也跑一些实验服务。它们对可靠性的要求不一样：实验可以重装，个人数据不能靠“应该没事”来保管。我整理这台机器时，先看访问入口和数据位置，再看还能装什么。",
    sections: [
      {
        "anchor": "先确定服务边界",
        "title": "哪些服务真的需要公网入口",
        content: [
          "Homepage 用来集中放入口，Tailscale 负责自己的设备之间的连接。只有确实要让外部访问的服务才放到反向代理后面。一个管理页面能配域名，不代表它就应该出现在公网。",
          "新增服务时，我先弄清楚三个位置：程序监听在哪里，数据写到哪里，备份放到哪里。容器名字可以改，端口也可以换，但如果数据目录没记下来，迁移时就得重新翻配置。"
        ]
      },
      {
        "anchor": "把维护纳入日常",
        "title": "看到绿色状态，还要知道它检查了什么",
        content: [
          "容器在运行，只说明进程没有退出。登录、上传和读取数据可能仍然有问题，所以监控结果要连同检查方式一起看。只探测首页的 HTTP 状态，就不要把结果理解成所有功能都正常。",
          "我也会用 AI 汇总状态和日志，但会保留检查时间和没能获取的数据。连不上某个服务，报告应该写“未检查”，而不是用上一次的正常结果补空。涉及删除、改网络和覆盖数据的操作，仍然单独确认。"
        ]
      },
      {
        "anchor": "自建真正带来的东西",
        "title": "更新之前，把退路留好",
        content: [
          "备份任务执行成功，和备份能够恢复，是两件事。要验证后者，应该在单独目录或测试实例里恢复一份，看看文件、权限和必要配置是否齐全，不能直接覆盖正在用的数据。",
          "更新服务前留下旧配置和版本号，更新后检查实际会用到的操作。出问题时，能先退回去比当场猜配置有用。至于闲置的实验服务，我宁愿先停掉：少一个后台任务，就少一份需要惦记的更新和日志。"
        ]
      }
    ],
  },
  {
    slug: "ai-study-workflow",
    title: "做 408 题库时，我先改了错题复习",
    category: "学习产品",
    date: "2026.08.02",
    readingTime: "3 分钟阅读",
    excerpt: "题目收藏得再多，也不等于会做。记录选错的原因、安排重做、核对 AI 解释，才是这套题库想解决的事。",
    image: "/assets/project-covers/408-web.webp",
    imageAlt: "408 学习产品概念封面",
    imagePosition: "center center",
    intro: "408 题库围绕四门课整理了搜索、作答、错题和复习入口。做这个项目时，我更在意答错之后还能不能找到这道题，而不是答完以后出现多漂亮的统计图。下面说说错题记录和 AI 解释为什么需要分开处理。",
    sections: [
      {
        "anchor": "从一次答错开始",
        "title": "先留下“我为什么选了这个”",
        content: [
          "错题列表至少要能找回题干、选项、自己的答案和正确答案。如果只留一个题号，过几天再看，很难想起当时到底混淆了什么。记录原因可以很短，比如“把页表项和页大小混了”，不用每道题都写成笔记。",
          "题库有间隔复习安排，不过到了复习时间，仍然要重新作答。看见熟悉的解析和自己能够算出答案，不是一回事。进度条可以提醒还有多少题，不能替我判断是否掌握。"
        ]
      },
      {
        "anchor": "让 AI 承接解释",
        "title": "问 AI 时，把卡住的那一步说出来",
        content: [
          "“讲一下这道题”容易得到一整段泛泛的解释。更有用的问法是把题目、选项和自己的推导一起给出，再问具体一步，例如“这里为什么不能把命中时间直接相加”。这样也更容易检查回答是否真的解决了疑问。",
          "模型解释仍然要和题目条件、标准答案或教材核对。尤其是计算题，应该把中间步骤写出来再验算。开源静态题库可以单独使用；账号同步和服务端 AI 需要额外后端，下载页面代码并不等于这些服务也已经配置好了。"
        ]
      },
      {
        "anchor": "把学习反馈给产品",
        "title": "笔记只留下一次会用到的内容",
        content: [
          "需要留到知识库的，是条件、结论和容易弄错的地方，不必把整段聊天都复制过去。比如同类题在什么前提下能用这个公式，换了哪个条件就不能用。重新遇到题目时，几行这样的记录比长篇解释好找。",
          "开发工具也会占复习时间。搜索不好用、错题找不到，值得修；只是想换个按钮样式，就先记下来。题库是帮我做题的，不该变成逃开做题的另一个理由。"
        ]
      }
    ],
  },
  {
    slug: "two-desk-setups",
    title: "学校和家里的两张桌子",
    category: "工作空间",
    date: "2026.07.29",
    readingTime: "2 分钟阅读",
    excerpt: "学校那张桌子要留地方看书，家里那张要能折腾硬件。颜色和设备不同，主要是因为用法不同。",
    image: "/assets/project-covers/two-desk-setups.webp",
    imageAlt: "黏土微缩书桌与桌面小物的概念封面",
    imagePosition: "center",
    intro: "站里的桌搭照片分成学校和家里两组。学校偏暖色，家里偏冷色，这是我自己的搭配习惯，不能据此说哪种灯光更利于学习。比起统一风格，我更关心书摊开以后有没有地方写字，接设备时要不要先搬一堆东西。",
    sections: [
      {
        "anchor": "学校强调收束",
        "title": "学校：先给书和纸留位置",
        content: [
          "学校这套主要用来学习和写代码。显示器、键盘当然要放得顺手，但桌面不能只按电脑使用来安排。书、草稿纸和手臂都需要空间，照片里看着干净不等于坐下来就舒服。",
          "收纳也不必复杂。常用的放在能直接拿到的位置，不常用的挪开。学习结束后能把桌面恢复到下一次可用的状态，比再加一件装饰更实在。"
        ]
      },
      {
        "anchor": "家里保留展开空间",
        "title": "家里：别把接口和走线堵死",
        content: [
          "家里这套还要放主机和音频设备，也会接硬件做实验。理线时如果只顾把线藏起来，换一根线就可能要把整套设备拉出来。接口能摸到、供电能分清，比背面完全看不见线重要。",
          "扩展空间不是必须塞满的空位。留一点桌面和插拔余量，临时接设备才不用先拆已有布置。我也不想为了让两组照片看起来像一套，就在学校和家里重复摆同样的东西。"
        ]
      },
      {
        "anchor": "桌搭是工作流的外壳",
        "title": "照片之外，还得坐下来试",
        content: [
          "我会用几个很普通的问题看一套桌搭：屏幕会不会反光，手放键盘上是否别扭，椅子能不能拉近，清理灰尘是否方便。这些不太适合当照片标题，却会影响每天怎么用它。",
          "所以这两套就保持不同。设备清单和照片可以当记录，不用把每次调整都解释成一套方法论。用着不顺手的地方，下次再改。"
        ]
      }
    ],
  },
  {
    slug: "solo-delivery-boundaries",
    title: "一个人做网站，先说清楚哪些不做",
    category: "独立开发",
    date: "2026.07.24",
    readingTime: "3 分钟阅读",
    excerpt: "页面、后台、咨询和部署都要做时，我会先列清楚首版范围，以及每一项怎么验收。",
    image: "/assets/project-covers/law-site.webp",
    imageAlt: "律师事务所数字站概念封面",
    imagePosition: "center top",
    intro: "做律所这类网站，首页只是一部分。服务介绍、人员、案例和文章要能找到，后面还会有人更新内容。一个人同时处理页面和部署，很容易把“可以做”写成“这版必须做”。我更愿意先把首版范围写具体。",
    sections: [
      {
        "anchor": "先把内容模型确定下来",
        "title": "先拿真实内容排一遍",
        content: [
          "占位标题很短，真实服务名称未必；示例文章只有两段，实际内容可能长得多。先用真实资料试列表和详情页，能早点看到标题换行、分类太多、图片比例不合适这些问题。不能只靠一张首屏截图判断完成度。",
          "同时要确认谁来更新、更新什么。如果人员和服务信息会变化，发布、修改和下架就要有对应入口。资料还没有准备好时，先标清缺项，不用编造案例把版面填满。"
        ]
      },
      {
        "anchor": "交互只解决明确问题",
        "title": "每加一个功能，就多写几条失败情况",
        content: [
          "在线咨询不能只测试消息发送成功，还要看无人接待、网络断开和人工接管时显示什么。AI 摘要也一样：生成失败时，原文应当仍然可读。功能说明里把这些情况写出来，比一句“支持智能咨询”更接近要做的工作。",
          "首版放不下的功能就单列，不藏在“后续优化”四个字里。至少说明它现在不提供，以及没有它时用户怎么完成事情。这样到验收时，不会双方想的根本不是同一版。"
        ]
      },
      {
        "anchor": "上线只是维护的开始",
        "title": "交付时，要能更新，也要能退回去",
        content: [
          "我会把域名、证书、配置和备份的位置留在交付记录里，但不把密码直接写进普通文档。发布前后检查首页、详情页和资源加载；旧版本先保留，发现问题可以退回，而不是在正在访问的目录里边改边试。",
          "做完一个网站，不意味着以后所有新增需求都已经包含。内容更新、故障处理和新功能开发是不同的工作，把它们分开说清楚，对自己和使用网站的人都省事。"
        ]
      }
    ],
  },

];

export function getBlogPost(slug?: string) {
  return blogPosts.find((post) => post.slug === slug);
}
