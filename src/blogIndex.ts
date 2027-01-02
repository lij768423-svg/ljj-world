// What the rest of the site needs to know about each post: its title, excerpt and cover, newest first. The writing
// is in blog.ts, which only the blog pages load, so the other pages do not download every article.
import { optimizedCovers } from "./assets/optimizedCovers";

export type BlogSummary = {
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
};

export const blogIndex: BlogSummary[] = [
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
  },
  {
    slug: "home-server-as-a-product",
    title: "家里那台服务器：入口、备份和更新",
    category: "自建基础设施",
    date: "2026.08.05",
    readingTime: "3 分钟阅读",
    excerpt: "装服务不难，难的是过一阵子还知道它的数据在哪、谁能访问、坏了怎么恢复。",
    image: "/assets/project-covers/home-lab.webp",
    imageAlt: "浅色托盘上的黑色服务器机箱和砖红色小工具",
    imagePosition: "center top",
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
  },
];

export function findBlogSummary(slug?: string) {
  return blogIndex.find((post) => post.slug === slug);
}
