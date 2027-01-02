// The projects behind /projects, the featured cards on the home page and the capability links on /about.
import { Books } from "@phosphor-icons/react/Books";
import { Browser } from "@phosphor-icons/react/Browser";
import { ChatCircleDots } from "@phosphor-icons/react/ChatCircleDots";
import { Code } from "@phosphor-icons/react/Code";
import { Cpu } from "@phosphor-icons/react/Cpu";
import { DeviceMobile } from "@phosphor-icons/react/DeviceMobile";
import { GlobeHemisphereEast } from "@phosphor-icons/react/GlobeHemisphereEast";
import { HardDrives } from "@phosphor-icons/react/HardDrives";
import { MapTrifold } from "@phosphor-icons/react/MapTrifold";
import { ShareNetwork } from "@phosphor-icons/react/ShareNetwork";
import type { ReactNode } from "react";
import { optimizedCovers } from "../assets/optimizedCovers";

export type ProjectPreview = {
  image: string;
  alt: string;
  width: number;
  height: number;
  srcSet?: string;
  sizes?: string;
  fit?: "cover" | "contain";
  position?: string;
};

export type Project = {
  id: string;
  title: string;
  description: string;
  category: "product" | "ai" | "system";
  kind: string;
  tags: string[];
  site?: string;
  repo?: string;
  /** Slug of the blog post about this project, linked from its paper. */
  article?: string;
  icon: ReactNode;
  cardPreview: ProjectPreview;
};

function projectCardPreview(id: string, title: string): ProjectPreview {
  const optimized = optimizedCovers[id as keyof typeof optimizedCovers];
  return {
    image: `/assets/project-covers/${id}.webp`,
    alt: `${title} AI 生成概念海报`,
    width: 1200,
    height: 750,
    ...(optimized ? { ...optimized, sizes: "(max-width: 680px) calc(100vw - 48px), 320px" } : {}),
  };
}

export const projects: Project[] = [
  {
    id: "408-web",
    title: "408 刷题库",
    description: "把刷题、错题复盘、间隔复习、AI 讲题和 Markdown 知识库串成一条学习路径。",
    category: "product",
    kind: "学习产品",
    tags: ["JavaScript", "Local-first", "AI"],
    site: "https://quiz.hermesjj.com/",
    repo: "https://github.com/lij768423-svg/408-",
    article: "ai-study-workflow",
    icon: <Books size={22} weight="duotone" />,
    cardPreview: projectCardPreview("408-web", "408 刷题库"),
  },
  {
    id: "408-harmony",
    title: "408 for HarmonyOS",
    description: "面向 HarmonyOS NEXT 的原生刷题端，支持离线题库、手势答题、KaTeX 与可选 AI 讲题。",
    category: "product",
    kind: "原生应用",
    tags: ["ArkTS", "HarmonyOS NEXT", "Offline"],
    repo: "https://github.com/lij768423-svg/408-for-harmony",
    icon: <DeviceMobile size={22} weight="duotone" />,
    cardPreview: projectCardPreview("408-harmony", "408 for HarmonyOS"),
  },
  {
    id: "ioschat",
    title: "Hermes for iOS",
    description: "从 ArkTS 迁移到 SwiftUI 的个人 AI 客户端，补齐 SSE、多会话、附件、Markdown 与公式。",
    category: "ai",
    kind: "AI 客户端",
    tags: ["SwiftUI", "UIKit", "SSE"],
    repo: "https://github.com/lij768423-svg/ioschat",
    icon: <ChatCircleDots size={22} weight="duotone" />,
    cardPreview: projectCardPreview("ioschat", "Hermes for iOS"),
  },
  {
    id: "law-site",
    title: "崇律律所数字站",
    description: "机构官网、在线咨询、AI 摘要、人工接管与 CMS 后台组成的真实客户交付。",
    category: "product",
    kind: "客户项目",
    tags: ["Next.js", "Payload CMS", "Playwright"],
    site: "https://lawweb.hermesjj.com/",
    icon: <Browser size={22} weight="duotone" />,
    cardPreview: projectCardPreview("law-site", "崇律律所数字站"),
  },
  {
    id: "local-inference-lab",
    title: "Local Inference Lab",
    description: "把自己显卡上跑大模型的启动参数、引擎补丁、实测数据和复测工具整理成可复现的配方，每套都写明显存和测试条件。",
    category: "ai",
    kind: "本地推理",
    tags: ["C++", "CUDA", "Benchmarks"],
    repo: "https://github.com/lij768423-svg/local-inference-lab",
    icon: <Cpu size={22} weight="duotone" />,
    cardPreview: {
      ...projectCardPreview("local-inference-lab", "Local Inference Lab"),
      alt: "Local Inference Lab 封面，三风扇显卡前排列着六根高低不同的柱子，最右侧一根为砖红色",
      position: "50% 50%",
    },
  },
  {
    id: "grok-register-panel",
    title: "Grok Register Panel",
    description: "把长链路浏览器任务、邮箱与代理池、失败恢复和运行统计收进一个实时控制面板。",
    category: "ai",
    kind: "自动化运维",
    tags: ["Python", "Camoufox", "Operations"],
    repo: "https://github.com/lij768423-svg/grok-register-panel",
    article: "grok-register-panel",
    icon: <Browser size={22} weight="duotone" />,
    cardPreview: {
      ...optimizedCovers["grok-register-panel"],
      sizes: "(max-width: 680px) calc(100vw - 48px), 320px",
      alt: "Grok Register Panel AI 生成概念海报",
    },
  },
  {
    id: "meshatlas",
    title: "MeshAtlas",
    description: "Tailscale tailnet 的实时地图：每台机器在哪、走直连还是中继、上面跑着什么，一屏看完。",
    category: "system",
    kind: "网络可视化",
    tags: ["Python", "Tailscale", "D3"],
    site: "https://lij768423-svg.github.io/meshatlas/",
    repo: "https://github.com/lij768423-svg/meshatlas",
    icon: <GlobeHemisphereEast size={22} weight="duotone" />,
    cardPreview: projectCardPreview("meshatlas", "MeshAtlas"),
  },
  {
    id: "grok2api-egress-enhancements",
    title: "Egress Quality Guard",
    description: "为 Grok2API 与 CPA 增加出口质量探测、隔离、迁移和自动恢复，避免异常节点继续承载请求。",
    category: "system",
    kind: "网络可靠性",
    tags: ["Go", "Proxy", "Observability"],
    repo: "https://github.com/lij768423-svg/grok2api-egress-enhancements",
    icon: <ShareNetwork size={22} weight="duotone" />,
    cardPreview: {
      ...optimizedCovers["grok2api-egress-enhancements"],
      sizes: "(max-width: 680px) calc(100vw - 48px), 320px",
      alt: "Egress Quality Guard AI 生成概念海报",
      width: 1024,
      height: 640,
    },
  },
  {
    id: "writing-studio",
    title: "Writing Studio",
    description: "把调研、选题确认、大纲、审校、配图和归档组织成有门禁的内容生产线。",
    category: "ai",
    kind: "内容工作流",
    tags: ["JavaScript", "Markdown", "AI Workflow"],
    repo: "https://github.com/lij768423-svg/writing-studio",
    icon: <Code size={22} weight="duotone" />,
    cardPreview: projectCardPreview("writing-studio", "Writing Studio"),
  },
  {
    id: "travel-agent",
    title: "行记 旅行规划 Agent",
    description: "可插拔城市的大模型旅行规划 Agent：一条命令接入新城市，网页端与 MCP 服务共用同一套排程与校验。",
    category: "ai",
    kind: "旅行规划 Agent",
    tags: ["LangGraph", "OR-Tools", "MCP"],
    repo: "https://github.com/lij768423-svg/pluggable-city-travel-agent",
    article: "pluggable-city-travel-agent",
    icon: <MapTrifold size={22} weight="duotone" />,
    cardPreview: projectCardPreview("travel-agent", "行记 旅行规划 Agent"),
  },
  {
    id: "tailscale-latency",
    title: "Tailscale 延迟测试",
    description: "把 Tailnet 节点间延迟、直连或 DERP 路径与探针状态汇总成可切换的网络拓扑。",
    category: "system",
    kind: "网络诊断工具",
    tags: ["Python", "Tailscale", "Three.js"],
    icon: <ShareNetwork size={22} weight="duotone" />,
    cardPreview: projectCardPreview("tailscale-latency", "Tailscale 延迟测试"),
  },
  {
    id: "home-lab",
    title: "Home Lab 基础设施",
    description: "围绕 Docker、Tailscale、Cloudflare、对象存储、监控与备份维护个人服务底座。",
    category: "system",
    kind: "自托管系统",
    tags: ["Docker", "Tailscale", "MinIO"],
    article: "home-server-as-a-product",
    icon: <HardDrives size={22} weight="duotone" />,
    cardPreview: projectCardPreview("home-lab", "Home Lab 基础设施"),
  },
];
