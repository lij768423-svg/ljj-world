import { ArrowLeft } from "@phosphor-icons/react/ArrowLeft";
import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { Star } from "@phosphor-icons/react/Star";
import { Link } from "wouter";
import { ExternalLink } from "../App";
import { MergeRail, changedLines, whereItWent } from "../components/MergeRail";
import { builtInGitHub, formatCount, formatDate, formatMoment } from "../data/github";
import { usePortfolioLanguage } from "../i18n/PortfolioLanguage";
import { useGitHub } from "../lib/liveGitHub";
import "./SubPage.css";
import "./OpenSourcePage.css";

const OWN_SHOWN = 6;
const LATEST_SHOWN = 4;
// The numbers come in once a day. After this many days without, the page says so.
const STALE_AFTER_DAYS = 3;

export function OpenSourcePage() {
  const github = useGitHub();
  const { language } = usePortfolioLanguage();
  // Sentences with numbers in them carry both languages, so the DOM translator leaves them alone.
  const say = (zh: string, en: string) => (language === "en" ? en : zh);
  const { totals: count, updatedAt } = github;
  const daysOld = typeof document === "undefined" ? 0 : Math.floor((Date.now() - Date.parse(updatedAt)) / 86_400_000);
  const totals = [
    { label: "被采用的 PR", value: count.pulls },
    { label: "涉及的仓库", value: count.repositories },
    { label: "我的仓库 star 合计", value: count.ownStars },
  ];
  const latest = github.pulls.slice(-LATEST_SHOWN).reverse();
  return (
    <div className="sub-page oss-page">
      <div className="sub-sheet oss-sheet section-shell">
        <div className="about-console-field" aria-hidden="true">
          <span className="about-field-track about-field-track-top" />
          <span className="about-field-track about-field-track-bottom" />
          <span className="about-field-pulse about-field-pulse-top" />
        </div>
        <div className="about-console-topline">
          <span className="about-topline-index" aria-hidden="true">01 / OPEN SOURCE</span>
          <span className="about-topline-rule" aria-hidden="true" />
          <Link className="sub-back" to="/about"><ArrowLeft size={11} weight="bold" aria-hidden="true" /><span>关于</span></Link>
          <span className="about-topline-status" data-no-translate>
            {say("数据更新于 ", "Updated ")}<time dateTime={updatedAt}>{formatMoment(updatedAt)}</time>
            {daysOld >= STALE_AFTER_DAYS ? <b className="oss-stale">{say(`，已 ${daysOld} 天没有更新`, `, ${daysOld} days ago`)}</b> : null}
          </span>
        </div>

        <header className="oss-lead">
          <div>
            <h1>开源贡献</h1>
            <p data-no-translate>
              {say(`我提交给别人的项目、已经被采用的 PR：${count.merged} 个直接合并`, `Pull requests other projects accepted from me: ${count.merged} merged`)}
              {count.takenIn ? say(`，${count.takenIn} 个由维护者收下代码后关闭，逐条核对过才算进来。`, `, and ${count.takenIn} closed after the maintainer took the code in, each checked by hand before it counted.`) : say("。", ".")}
            </p>
          </div>
          <dl className="oss-totals">
            {totals.map(({ label, value }) => (
              <div key={label}><dt>{label}</dt><dd>{formatCount(value)}</dd></div>
            ))}
          </dl>
        </header>

        <section className="oss-latest" aria-labelledby="oss-latest-title">
          <div className="sub-heading">
            <h2 id="oss-latest-title">最近采用</h2>
            {count.lately.pulls ? <p data-no-translate>{say(`近 30 天 ${count.lately.pulls} 个 PR，${count.lately.repositories} 个仓库`, `Last 30 days: ${count.lately.pulls} PRs, ${count.lately.repositories} repositories`)}</p> : null}
          </div>
          <ul>
            {latest.map((pull) => (
              <li key={pull.url}>
                <ExternalLink href={pull.url}>
                  <span className="oss-latest-repo" data-no-translate>{pull.repository} #{pull.number}</span>
                  <strong data-no-translate>{pull.title}</strong>
                  <span className="oss-latest-meta" data-no-translate>
                    <time dateTime={pull.date}>{formatDate(pull.date)}</time> <span>{changedLines(pull)}</span>
                    {whereItWent(pull, language).slice(0, 1).map((part) => <span key={part}> {part}</span>)}
                  </span>
                </ExternalLink>
              </li>
            ))}
          </ul>
        </section>

        {/* A newer snapshot starts the drawing over: its marker belongs to a pull request of the old one. */}
        <MergeRail key={github === builtInGitHub ? "built-in" : "live"} github={github} />

        <section className="oss-own" aria-labelledby="oss-own-title">
          <div className="sub-heading">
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
