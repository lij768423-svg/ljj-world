import "../styles/systems.css"; // before the component styles below, which build on it
import { Database } from "@phosphor-icons/react/Database";
import { GlobeHemisphereWest } from "@phosphor-icons/react/GlobeHemisphereWest";
import { HardDrives } from "@phosphor-icons/react/HardDrives";
import { OpenAiLogo } from "@phosphor-icons/react/OpenAiLogo";
import { Stack } from "@phosphor-icons/react/Stack";
import { useEffect, useState, type ReactNode } from "react";
import { MobileServerStory } from "../components/MobileServerStory";
import { serverSnapshot as server } from "../data/server";

import { ServerExplodedStory } from "../components/ServerExplodedStory";
const serverFacts = [
  { label: "主机", value: server.host },
  { label: "当时运行容器", value: String(server.runningContainers) },
  { label: "内存", value: server.memory },
  { label: "NVMe 存储", value: server.nvme },
  { label: "显卡", value: server.gpus },
  { label: "操作系统", value: server.os },
] as const;

type TopologyCategoryId = "network" | "hardware" | "agent" | "data" | "containers";

export type TopologyService = {
  id: string;
  name: string;
  kind: string;
  description: string;
  connection: string;
  deployment: string;
} & (
  | { archived: true; entryLabel: "历史部署"; entryUrl?: never }
  | { archived?: false; entryLabel: string; entryUrl?: string }
);

type TopologyCategory = {
  id: TopologyCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  x: number;
  y: number;
  icon: ReactNode;
  services: TopologyService[];
};

export const topologyCategories: TopologyCategory[] = [
  {
    id: "network",
    label: "网络与入口",
    shortLabel: "NETWORK",
    description: "把公开入口、私有接入、反向代理和端到端检查拆成不同边界。",
    x: 19,
    y: 25,
    icon: <GlobeHemisphereWest size={43} weight="thin" />,
    services: [
      {
        id: "tailscale",
        name: "Tailscale",
        kind: "私有接入",
        description: "远程开发、后台和管理端只在 Tailnet 内访问。",
        connection: "设备到主机的加密直连",
        deployment: "宿主机运行 tailscaled；双口 2.5G 网卡做 active-backup bonding，后台和管理端绑 Tailnet。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "cloudflare",
        name: "Cloudflare Tunnel",
        kind: "公开入口",
        description: "只把需要公开的项目域名送入公网，不直接暴露家庭网络端口。",
        connection: "公开域名到指定内网服务",
        deployment: "cloudflared 容器只建立出站隧道，公开域名按服务单独放行；408 Quiz 改由日本节点的 Caddy 经 chisel 反向隧道回源。",
        entryLabel: "查看公开项目",
        entryUrl: "https://quiz.hermesjj.com",
      },
      {
        id: "caddy",
        name: "Caddy",
        kind: "服务路由",
        description: "为代理面板注入后端地址，并把浏览器请求转发到内部服务。",
        connection: "9097 到 MetaCubeXD 与 Mihomo API",
        deployment: "management Compose 中运行独立 Caddy 容器，Caddyfile 只读挂载。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "uptime-kuma",
        name: "Uptime Kuma",
        kind: "可用性",
        description: "从用户视角持续检查网页和接口，而不只判断容器是否运行。",
        connection: "服务响应到状态记录",
        deployment: "Docker Compose 运行，持续探测关键网页与接口的真实响应。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "network-probe",
        name: "延迟探针",
        kind: "链路诊断",
        description: "并行测量节点延迟，并区分直连、DERP 与无响应状态。",
        connection: "Tailnet 多节点探测",
        deployment: "tailscale-latency 容器并行探测节点，结果在浏览器中实时刷新。",
        entryLabel: "仅 Tailnet 内可用",
      },
    ],
  },
  {
    id: "agent",
    label: "Agent 与 AI",
    shortLabel: "AGENT",
    description: "模型网关、代理任务和生成工作流共享同一套服务器能力。",
    x: 81,
    y: 25,
    icon: <OpenAiLogo size={43} weight="thin" />,
    services: [
      {
        id: "sub2api",
        name: "Sub2API",
        kind: "模型网关",
        description: "集中管理上游模型、兼容接口与调用配额。",
        connection: "客户端到多模型上游",
        deployment: "Docker Compose 连接 PostgreSQL、Redis 与兼容代理，管理端单独绑定 Tailnet。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "cli-proxy-api",
        name: "CLIProxyAPI",
        kind: "客户端网关",
        description: "我曾用它为编辑器和命令行工具提供统一的模型接口。",
        connection: "编辑器与本地工具到多家模型上游",
        deployment: "当时用 Docker 部署，配置与插件数据分别挂载。",
        archived: true,
        entryLabel: "历史部署",
      },
      {
        id: "qwen4",
        name: "Qwen4-35B-A3B",
        kind: "本地推理",
        description: "Strata 引擎加载 Qwen4-35B-A3B 量化权重，支持图文输入和 320K 上下文，供本机工具和长期记忆调用。",
        connection: "3080 到本机网关与 OpenAI 兼容接口",
        deployment: "这套方案将模型权重留在本机，由本地网关转发推理请求。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "comfyui",
        name: "ComfyUI",
        kind: "图像工作流",
        description: "本地编排图片生成和处理节点，生成结果回到自己的存储。",
        connection: "GPU 到生成结果与本地存储",
        deployment: "Docker Compose 直连 NVIDIA GPU，工作流与模型保存在独立数据卷。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "agent-console",
        name: "Agent Console",
        kind: "任务工作台",
        description: "在浏览器里管理项目分支、任务队列和执行记录。",
        connection: "仓库到代理进程",
        deployment: "Vite 工作台按需启动，只在 Tailnet 内提供配置与任务管理界面。",
        entryLabel: "仅 Tailnet 内可用",
      },
    ],
  },
  {
    id: "hardware",
    label: "硬件与算力",
    shortLabel: "HARDWARE",
    description: "计算、显存、存储和传感器共同构成可长期维护的本地底座。",
    x: 19,
    y: 70,
    icon: <HardDrives size={43} weight="thin" />,
    services: [
      {
        id: "cpu",
        name: server.cpuModel,
        kind: "计算",
        description: `${server.cpuCores} 核 ${server.cpuThreads} 线程，配 ${server.memory} DDR5，跑容器、编译、转码和并行代理。`,
        connection: "主机计算核心到全部工作负载",
        deployment: "装在 ASUS ProArt X870E-CREATOR WIFI 上，运行 Ubuntu 26.04 LTS；四条 32 GB DDR5 为了稳定降到 3600 MT/s 运行，开 EXPO 5600 时读大文件会静默出错。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "gpu",
        // Keep "+ 3080" together so a wrapped heading breaks after the first card.
        name: server.gpus.replace(" + ", " +\u00a0"),
        kind: "双 GPU",
        description: `${server.primaryGpu.name} 配有 ${server.primaryGpu.memoryGB} GB 显存，${server.secondaryGpu.name} 配有 ${server.secondaryGpu.memoryGB} GB 显存。`,
        connection: "本地推理与图像生成",
        deployment: `采集时的驱动版本为 ${server.driver}。容器可通过 CDI 选择显卡。`,
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "nvme",
        name: `${server.nvme} NVMe`,
        kind: "存储",
        description: "三块 2 TB NVMe 分别承载系统、应用数据与扩展存储，两块 4 TB 机械盘负责归档与冷备份。",
        connection: "容器卷与个人数据",
        deployment: "990 EVO Plus 承载系统，990 PRO 承载应用数据，Kingston 用作扩展存储；两块 WD 4 TB SATA 盘分别存放下载与归档、服务器备份与 Time Machine。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "beszel",
        name: "Beszel / Netdata",
        kind: "主机指标",
        description: "从轻量概览进入完整指标，观察资源变化和异常趋势。",
        connection: "传感器到两级监控面板",
        deployment: "Beszel Agent 提供轻量概览，Netdata 通过 host 网络采集深度指标。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "hw-control",
        name: "硬件控制",
        kind: "温度与风扇",
        description: "我曾把传感器读数、风扇策略和温度阈值放在同一屏。",
        connection: "传感器到人工接管",
        deployment: "当时用 Python 编写控制台，由用户级 systemd 管理。",
        archived: true,
        entryLabel: "历史部署",
      },
    ],
  },
  {
    id: "data",
    label: "个人数据",
    shortLabel: "DATA",
    description: "照片、文件、网页归档和 AI 记忆保留在自己能备份与迁移的存储中。",
    x: 81,
    y: 70,
    icon: <Database size={43} weight="thin" />,
    services: [
      {
        id: "immich",
        name: "Immich",
        kind: "照片与视频",
        description: "手机原图自动回到自己的时间线和本地存储。",
        connection: "手机到相册主库与机器学习服务",
        deployment: "Compose 由应用、PostgreSQL、Redis 与机器学习容器组成，识别跑在 CPU 上，照片落在本地库。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "hindsight",
        name: "Hindsight",
        kind: "长期记忆",
        description: "把对话和运维记录抽成可检索的记忆，几个 AI 客户端共用同一份。",
        connection: "AI 客户端到事实抽取与混合检索",
        deployment: "Compose 由应用和带 pgvector 的 PostgreSQL 组成，事实抽取交给本地的 Qwen4，每天自动备份。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "minio",
        name: "MinIO",
        kind: "对象存储",
        description: "为项目截图、生成图片和应用文件提供统一对象接口。",
        connection: "应用到 S3 兼容存储",
        deployment: "MinIO 容器分别提供 S3 API 与管理控制台，对象写入独立数据卷。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "restic",
        name: "Restic",
        kind: "加密备份",
        description: "每晚把数据库和应用数据加密备份到另外三块盘，每月校验一次。",
        connection: "服务数据到三份本地加密仓库",
        deployment: "systemd 定时器先导出数据库与应用状态，再由 restic 分别写入系统盘、Kingston NVMe 和 WD 机械盘上的独立仓库；每天的健康检查推送到 Uptime Kuma。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "wechat-archive",
        name: "公众号归档",
        kind: "网页收藏",
        description: "批量保存公众号文章，HTML 保留原文排版，避免重要资料随原文删除消失。",
        connection: "公众号文章到本地 HTML 归档",
        deployment: "归档工具在容器里运行，数据保存在独立目录。",
        entryLabel: "仅 Tailnet 内可用",
      },
    ],
  },
  {
    id: "containers",
    label: "容器与日常工具",
    shortLabel: "CONTAINERS",
    description: `${server.capturedAt} 的快照记录了 ${server.runningContainers} 个运行容器和 ${server.composeProjects} 个 Compose 项目。`,
    x: 50,
    y: 87,
    icon: <Stack size={43} weight="thin" />,
    services: [
      {
        id: "homepage",
        name: "Homepage",
        kind: "统一入口",
        description: "把常用服务、健康状态和主机资源放在同一屏。",
        connection: "人到全部服务与 Docker 状态",
        deployment: "固定镜像的 Compose 服务读取配置与 Docker 状态，绑定 Tailnet 3001。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "vaultwarden",
        name: "Vaultwarden",
        kind: "密码管理",
        description: "电脑与手机共用自己的 Bitwarden 兼容密码库。",
        connection: "设备到加密凭据与备份",
        deployment: "Docker 容器只监听本机回环地址，通过 Cloudflare Tunnel 提供受保护入口。",
        entryLabel: "打开密码库",
        entryUrl: "https://vault.hermesjj.com",
      },
      {
        id: "memos",
        name: "Memos",
        kind: "轻量记录",
        description: "快速保存灵感、命令和生活片段，再决定是否长期归档。",
        connection: "浏览器到本地数据卷与备份",
        deployment: "Docker Compose 使用本地数据卷，服务只绑定 Tailnet 5230。",
        entryLabel: "仅 Tailnet 内可用",
      },
      {
        id: "stirling",
        name: "Stirling PDF",
        kind: "本地工具",
        description: "我曾用它在本地合并、拆分和压缩 PDF。",
        connection: "文档到本地处理",
        deployment: "当时用 Docker Compose 部署，文件在本机处理。",
        archived: true,
        entryLabel: "历史部署",
      },
      {
        id: "docker",
        name: "Docker",
        kind: "运行底座",
        description: "应用、数据库与依赖隔离运行，并按统一方式检查和备份。",
        connection: "Compose 项目到容器、网络与数据卷",
        deployment: `Docker ${server.dockerMajor} 上的 Compose 项目统一归档，Portainer 通过 Docker Socket 查看容器和数据卷。`,
        entryLabel: "仅 Tailnet 内可用",
      },
    ],
  },
];

function ServerTopology() {
  const [isPhone, setIsPhone] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setIsPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (isPhone) return <MobileServerStory categories={topologyCategories} facts={serverFacts} capturedAt={server.capturedAt} />;
  return <ServerExplodedStory categories={topologyCategories} facts={serverFacts} capturedAt={server.capturedAt} visualOnly />;
}

export function SystemsPage() {
  return <ServerTopology />;
}
