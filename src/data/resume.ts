// What /resume says, both languages side by side so an edit cannot leave one of them behind. The page goes by my
// handle: no legal name, no phone number, and no paper titles or DOIs, since those pages name their authors. Keep all
// of that out of comments, tests and commit messages too, because this repository is public. It also leaves out what
// a client has not published yet. Counts of pull requests and stars come from the GitHub data.
import { builtInGitHub, formatCount, type GitHubData } from "./github";

export type Text = string | { zh: string; en: string };

/** Public already: it is the address on my GitHub profile. */
export const email = "lij768423@gmail.com";

type Lanes = GitHubData["lanes"];
// By GitHub's id for the repository, which outlives a rename; the name is for data without ids. A project the data does
// not have must not read as "0 accepted": the count from the build stands in, and a build without it fails.
function accepted(lanes: Lanes, id: number, name: string) {
  const find = (from: Lanes) => from.find((lane) => lane.id === id) ?? from.find((lane) => lane.id === undefined && lane.name === name);
  const lane = find(lanes) ?? find(builtInGitHub.lanes);
  if (!lane) throw new Error(`The GitHub data has no ${name} (${id}), which the resume counts`);
  return lane.pulls.length;
}

// The project names below are text: when a project is renamed, change them here.
export function describeResume({ pulls, lanes, takenIn, ownStars }: GitHubData) {
  const strata = accepted(lanes, 1385946301, "Niko1221/Strata");
  const maya = accepted(lanes, 1407997858, "mw00/MayaEngine");
  const grok2api = accepted(lanes, 1073538908, "chenyme/grok2api");
  const stars = formatCount(ownStars);

  return {
    name: "ljj",
    role: { zh: "求职意向：Agent 研发、AI 应用开发", en: "Looking for: agent engineering, AI application development" },

    education: {
      school: { zh: "杭州电子科技大学", en: "Hangzhou Dianzi University" },
      detail: { zh: "计算机科学与技术，本科在读，2027 届", en: "Undergraduate in Computer Science and Technology, class of 2027" },
    },

    skills: [
      {
        name: { zh: "语言与框架", en: "Languages and frameworks" },
        detail: { zh: "Python、TypeScript；FastAPI、Next.js、Vue；PostgreSQL、Redis。Go 和 C++ / CUDA 有开源贡献。", en: "Python, TypeScript; FastAPI, Next.js, Vue; PostgreSQL, Redis. Open-source contributions in Go and C++ / CUDA." },
      },
      {
        name: { zh: "Agent 与算法", en: "Agents and algorithms" },
        detail: { zh: "LangGraph、MCP 服务、RAG 混合检索、结构化输出、基线对照与消融；OR-Tools 约束求解。", en: "LangGraph, MCP servers, hybrid-retrieval RAG, structured output, baselines and ablations; constraint solving with OR-Tools." },
      },
      {
        name: { zh: "工程实践", en: "Engineering" },
        detail: { zh: "SSE 流式接口、重试与熔断、线上数据分析、pytest 自动化测试、Linux 部署。", en: "SSE streaming, retries and circuit breaking, production data analysis, pytest suites, Linux deployment." },
      },
    ],

    // The claim is set large, the detail follows it as one sentence.
    openSource: {
      claim: { zh: `${pulls.length} 个 PR 被 ${lanes.length} 个外部仓库采用`, en: `${pulls.length} pull requests accepted by ${lanes.length} outside repositories` },
      detail: {
        zh: `${pulls.length - takenIn} 个直接合并，${takenIn} 个由维护者收下代码后关闭。自己的仓库累计 ${stars} star。`,
        en: `${pulls.length - takenIn} merged, ${takenIn} taken in by the maintainers and then closed. My own repositories have ${stars} stars.`,
      },
    },

    projects: [
      {
        id: "travel-agent",
        name: { zh: "行记：旅行规划 Agent", en: "Xingji: a travel-planning agent" },
        kind: { zh: "本科毕业设计", en: "Undergraduate thesis project" },
        period: { zh: "2026.10 – 至今", en: "2026.10 – present" },
        stack: "Python · FastAPI · LangGraph · OR-Tools · Vue 3 · MCP",
        points: [
          { zh: "LangGraph 串起解析、检索、选点、排程和校验。大模型只负责解析和选点，其余交给确定性算法。", en: "LangGraph connects parsing, retrieval, place selection, scheduling and validation. The language model only parses and selects; deterministic algorithms do the rest." },
          { zh: "先按距离把景点聚成片区，再用 OR-Tools 处理开放时间、用餐窗口和必去点。已接入 10 座城市，换城市只改配置。", en: "Places are clustered by distance, then OR-Tools handles opening hours, meal windows and must-see stops. Ten cities are live, and adding one only takes configuration." },
          { zh: "用杭州的 20 个用户画像做离线评测：约束全部满足，景点之间的空档缩短 35.4%。", en: "In an offline evaluation with 20 user profiles for Hangzhou, every constraint was met and idle time between stops fell by 35.4%." },
        ],
        links: [
          { label: "melancholy.live", href: "https://melancholy.live/" },
          { label: { zh: "源代码", en: "Source" }, href: "https://github.com/lij768423-svg/pluggable-city-travel-agent" },
        ],
      },
      {
        id: "inference",
        name: { zh: "本地大模型推理：Strata、MayaEngine", en: "Local LLM inference: Strata, MayaEngine" },
        kind: { zh: "开源贡献", en: "Open-source contributions" },
        period: { zh: "2026.11 – 2026.12", en: "2026.11 – 2026.12" },
        stack: "C++ · CUDA",
        points: [
          { zh: `Strata 官方采用 ${strata} 个 PR，MayaEngine 采用 ${maya} 个。`, en: `${strata} pull requests accepted by Strata itself and ${maya} by MayaEngine.` },
          { zh: "显存放不下的 MoE 专家，改为从锁页内存提前一轮送进 GPU。RTX 4090 上读长提示快约 1.3–1.8 倍，随 MayaEngine v1.1.83 发布。", en: "MoE experts that do not fit in VRAM are now streamed from pinned memory one round ahead. Long prompts read about 1.3–1.8× faster on an RTX 4090; shipped in MayaEngine v1.1.83." },
          { zh: "长上下文的校验步改用多块并行 top-k：25 万 token 时单次从 889 µs 降到 114.5 µs，按长度自动切换的可选项随 Strata v0.2.37 发布。", en: "The long-context verification step now uses a parallel split top-k: 889 µs down to 114.5 µs at 250K tokens. The option that switches by context length shipped in Strata v0.2.37." },
        ],
        links: [
          { label: { zh: "补丁与实测", en: "Patches and benchmarks" }, href: "https://github.com/lij768423-svg/local-inference-lab" },
        ],
      },
      {
        id: "gateway",
        name: { zh: "模型 API 网关质量守护：grok2api", en: "Quality guard for a model API gateway: grok2api" },
        kind: { zh: "开源贡献", en: "Open-source contributions" },
        period: { zh: "2026.08 – 2026.10", en: "2026.08 – 2026.10" },
        stack: "Go · Python · SSE",
        points: [
          { zh: `上游采用了 ${grok2api} 个 PR。`, en: `${grok2api} pull requests accepted upstream.` },
          { zh: "流式响应先扣住检查，确认有真实推理才放行，否则重试；次数用完就明确报错，不把残缺结果交给用户。", en: "Streamed responses are held and checked, released only once real reasoning is found, and retried otherwise. When retries run out the request fails clearly instead of passing on a broken answer." },
          { zh: "分析 7 天、1.17 万次请求的审计数据，按部署时间切分，定位到自己一次修复引入的回归，写单测复现后修好。", en: "Split seven days of audit data (11,700 requests) by deployment time and traced a regression to one of my own fixes, then reproduced it in a unit test and repaired it." },
        ],
        links: [
          { label: { zh: "质量守护仓库", en: "Quality guard repository" }, href: "https://github.com/lij768423-svg/grok2api-egress-enhancements" },
        ],
      },
      {
        id: "law-site",
        name: { zh: "崇律律所数字站", en: "Chonglü Law website" },
        kind: { zh: "客户项目，独立开发与运维", en: "Client project, built and run alone" },
        period: { zh: "2026.07 – 至今", en: "2026.07 – present" },
        stack: "Next.js · TypeScript · Payload CMS · PostgreSQL · Redis",
        points: [
          { zh: "官网、在线咨询和内容后台。律所自己发文，咨询可以转人工接待并跟进回电。", en: "The public site, online consultation and content back office. The firm publishes its own articles, and a consultation can be handed to a person and followed up by phone." },
          { zh: "悬停时预取页面，跨境换页从约 0.7 秒降到约 20 毫秒。", en: "Pages are prefetched on hover, which cut cross-border page changes from about 0.7 seconds to about 20 milliseconds." },
          { zh: "Docker Compose 部署，每日异地备份；换版前先演练数据库迁移和回滚。", en: "Deployed with Docker Compose and backed up off-site daily. Database migration and rollback are rehearsed before each release." },
        ],
        links: [{ label: "lawweb.hermesjj.com", href: "https://lawweb.hermesjj.com/" }],
      },
    ],

    papers: {
      zh: "以第一作者发表过 2 篇英文论文（2025、2026），题目可以来信索取。",
      en: "First author of two papers, published in 2025 and 2026. Write to me for the titles.",
    },

    awards: [
      { zh: "美国大学生数学建模竞赛（MCM/ICM）Honorable Mention", en: "MCM/ICM, Honorable Mention" },
      { zh: "2024 年第十四届 MathorCup 数学应用挑战赛，本科生组分赛区二等奖（团队）", en: "14th MathorCup, 2024, regional second prize, undergraduate group (team)" },
    ],
  } satisfies Record<string, unknown>;
}
