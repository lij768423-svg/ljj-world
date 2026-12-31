// The English copy: the translation table plus the patterns for text built from data. It is about a third of the
// site's first script, so only visits that show English load it (loadEnglish in PortfolioLanguage.tsx).
import { portfolioTranslations } from "./portfolioTranslations";

function translateDynamicText(value: string) {
  // /systems copy built from the server snapshot (src/data/server.ts).
  let server = value.match(/^数据采集于 (\d{4}-\d{2}-\d{2})$/u);
  if (server) return `Snapshot taken ${server[1]}`;
  server = value.match(/^(\d+) 核 (\d+) 线程，配 (\d+ Gi?B) DDR5，跑容器、编译、转码和并行代理。$/u);
  if (server) return `${server[1]} cores and ${server[2]} threads with ${server[3]} of DDR5 for containers, compiles, transcodes, and parallel agents.`;
  server = value.match(/^主机快照 · (\d{4}-\d{2}-\d{2})$/u);
  if (server) return `Host snapshot · ${server[1]}`;
  server = value.match(/^(.+) 配有 (\d+) GB 显存，(.+) 配有 (\d+) GB 显存。$/u);
  if (server) return `The ${server[1]} has ${server[2]} GB of VRAM and the ${server[3]} has ${server[4]} GB.`;
  server = value.match(/^采集时的驱动版本为 ([\d.]+)。容器可通过 CDI 选择显卡。$/u);
  if (server) return `The driver version at capture was ${server[1]}. Containers can select a GPU through CDI.`;
  server = value.match(/^(\d{4}-\d{2}-\d{2}) 的快照记录了 (\d+) 个运行容器和 (\d+) 个 Compose 项目。$/u);
  if (server) return `The ${server[1]} snapshot recorded ${server[2]} running containers and ${server[3]} Compose projects.`;
  server = value.match(/^Docker (\d+) 上的 Compose 项目统一归档，Portainer 通过 Docker Socket 查看容器和数据卷。$/u);
  if (server) return `Compose projects on Docker ${server[1]} are archived in one place, and Portainer inspects containers and volumes through the Docker socket.`;

  // /open-source copy built from the GitHub snapshot (src/data/github.ts).
  const oss = value.match(/^(?:([\w.-]+\/[\w.-]+) 的分支|(\d+) 个 PR|(\d+) 个被采用的 PR|全部 (\d+) 个公开仓库|更新于 ([\d.]+))$/u);
  if (oss) {
    const [, parent, pulls, accepted, repositories, date] = oss;
    if (parent) return `Fork of ${parent}`;
    if (pulls) return pulls === "1" ? "1 PR" : `${pulls} PRs`;
    if (accepted) return `${accepted} accepted PRs`;
    return repositories ? `All ${repositories} public repositories` : `Updated ${date}`;
  }

  let match = value.match(/^(\d+) 个真实项目，按产品、AI 工具与服务器项目整理。$/u);
  if (match) return `${match[1]} real projects across products, AI tools, and infrastructure.`;

  match = value.match(/^(\d+) 个持续生长的项目$/u);
  if (match) return `${match[1]} evolving projects`;

  match = value.match(/^第 (\d+) 张，共 (\d+) 张$/u);
  if (match) return `${match[1]} of ${match[2]}`;

  match = value.match(/^(\d+) 分钟$/u);
  if (match) return `${match[1]} min`;

  match = value.match(/^(\d+) 节$/u);
  if (match) return `${match[1]} sections`;

  match = value.match(/^(.+) 项目地址$/u);
  if (match) return `${match[1]} links`;

  return null;
}

/** The English for a trimmed Chinese string with single spaces, or null when there is none. */
export function lookUpEnglish(text: string): string | null {
  return portfolioTranslations[text] ?? translateDynamicText(text);
}
