import { ArrowLeft } from "@phosphor-icons/react/ArrowLeft";
import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { Star } from "@phosphor-icons/react/Star";
import { Link } from "wouter";
import { ExternalLink } from "../App";
import { MergeRail } from "../components/MergeRail";
import { formatCount, formatDate, github, lanes, pulls } from "../data/github";
import "./OpenSourcePage.css";

const OWN_SHOWN = 6;

const totals = [
  { label: "被采用的 PR", value: pulls.length },
  { label: "涉及的仓库", value: lanes.length },
  { label: "我的仓库 star 合计", value: github.ownStars },
];

export function OpenSourcePage() {
  return (
    <div className="oss-page">
      <div className="oss-sheet section-shell">
        <div className="about-console-field" aria-hidden="true">
          <span className="about-field-track about-field-track-top" />
          <span className="about-field-track about-field-track-bottom" />
          <span className="about-field-pulse about-field-pulse-top" />
        </div>
        <div className="about-console-topline">
          <span className="about-topline-index" aria-hidden="true">03 / OPEN SOURCE</span>
          <span className="about-topline-rule" aria-hidden="true" />
          <Link className="oss-back" to="/projects"><ArrowLeft size={11} weight="bold" aria-hidden="true" /><span>项目索引</span></Link>
          <span className="about-topline-status">{`数据采集于 ${github.capturedAt}`}</span>
        </div>

        <header className="oss-lead">
          <div>
            <h1>开源动态</h1>
            <p>我提交给别人的项目、已经被采用的 PR。标了版本号的，是代码随发布版收录、PR 直接关闭的。</p>
          </div>
          <dl className="oss-totals">
            {totals.map(({ label, value }) => (
              <div key={label}><dt>{label}</dt><dd>{formatCount(value)}</dd></div>
            ))}
          </dl>
        </header>

        <MergeRail />

        <section className="oss-own" aria-labelledby="oss-own-title">
          <div className="oss-heading">
            <h2 id="oss-own-title">我自己的仓库</h2>
            <ExternalLink className="oss-more" href={github.repositoriesUrl}>
              <span>{`全部 ${github.ownRepositories.length} 个公开仓库`}</span><ArrowUpRight size={11} weight="bold" aria-hidden="true" />
            </ExternalLink>
          </div>
          <ul>
            {github.ownRepositories.slice(0, OWN_SHOWN).map((repository) => (
              <li key={repository.name}>
                <ExternalLink href={repository.url}>
                  <strong data-no-translate>{repository.name}</strong>
                  <span className="oss-own-stars"><Star size={11} weight="fill" aria-hidden="true" />{formatCount(repository.stars)}<span className="sr-only">颗 star</span></span>
                  <span className="oss-own-meta">
                    {repository.language ? <span data-no-translate>{repository.language}</span> : null}
                    <span>{`更新于 ${formatDate(repository.pushedAt)}`}</span>
                  </span>
                </ExternalLink>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
