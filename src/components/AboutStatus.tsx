import type { CSSProperties } from "react";
import { Link } from "wouter";
import { pulls } from "../data/github";
import { serverSnapshot } from "../data/server";
import { usePortfolioLanguage } from "../i18n/PortfolioLanguage";

// Each digit is a short column that rolls up to its number once, when the page opens (CSS, see .about-roll).
function RollingDigits({ value, start = 0 }: { value: string | number; start?: number }) {
  return (
    <span className="about-roll">
      {Array.from(String(value), (character, index) => {
        const digit = Number.parseInt(character, 10);
        if (Number.isNaN(digit)) return <span key={index}>{character}</span>;
        const rows = Array.from({ length: (digit === 0 ? 10 : digit) + 1 }, (_, row) => row % 10);
        return (
          <span className="about-roll-digit" key={index}>
            <span
              style={{ "--roll-rows": rows.length, "--roll-delay": `${200 + (start + index) * 30}ms` } as CSSProperties}
            >
              {rows.map((row, position) => <i key={position}>{row}</i>)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** The way to /open-source, in the same line so the page keeps its height. */
export function AboutAcceptedPulls() {
  const { language } = usePortfolioLanguage();
  const label = language === "en"
    ? `${pulls.length} accepted PRs. Open the open-source page`
    : `${pulls.length} 个被采用的 PR。查看开源动态`;

  return (
    <Link className="about-topline-pulls" to="/open-source" aria-label={label} data-no-translate>
      <span aria-hidden="true">{pulls.length} ACCEPTED PRS</span>
    </Link>
  );
}

export function AboutStatus() {
  const { language } = usePortfolioLanguage();
  const { capturedAt, composeProjects, runningContainers } = serverSnapshot;
  // The words are in the page's language already, so the DOM translator leaves the link alone.
  const label = language === "en"
    ? `Server snapshot, ${runningContainers} containers, ${composeProjects} Compose projects, captured ${capturedAt}. Open the server page`
    : `服务器快照，${runningContainers} 个容器，${composeProjects} 个 Compose 项目，采集于 ${capturedAt}。查看服务器`;

  return (
    <Link className="about-topline-status" to="/systems" aria-label={label} data-no-translate>
      <span className="about-topline-status-line" aria-hidden="true">
        <i className="about-topline-dot" />
        <span>{language === "en" ? "SNAPSHOT" : "快照"}</span>
        <span>/ <RollingDigits value={runningContainers} /> CONTAINERS</span>
        <span className="about-topline-more">/ <RollingDigits value={composeProjects} start={3} /> COMPOSE</span>
        <span className="about-topline-more">/ <RollingDigits value={capturedAt} start={5} /></span>
      </span>
    </Link>
  );
}
