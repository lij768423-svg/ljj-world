import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { Star } from "@phosphor-icons/react/Star";
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect, useState, type CSSProperties } from "react";
import { ExternalLink } from "../App";
import { formatCount, formatDate, type AcceptedPull, type GitHubData } from "../data/github";
import { usePortfolioLanguage } from "../i18n/PortfolioLanguage";

// Critically damped, and quick: the marker answers the pointer. A new target bends the running move.
const markerSpring = { stiffness: 340, damping: 37 };
// The words wait until the pointer rests on one pull request, so a sweep along the rail does not flash
// every title it passes.
const REST_MS = 90;

const changedLines = ({ additions, deletions }: AcceptedPull) => `+${formatCount(additions)} −${formatCount(deletions)}`;
const variables = (values: Record<string, number>) => values as CSSProperties;

// One list for every reader: a phone and a screen reader get it as it is, repository by repository, and
// wide screens with a pointer lay the same links out as lines on a time rail (OpenSourcePage.css).
export function MergeRail({ github: { pulls, lanes, rail } }: { github: GitHubData }) {
  const latest = pulls[pulls.length - 1];
  const reduceMotion = useReducedMotion();
  const { language } = usePortfolioLanguage();
  // Sits inside links that keep GitHub's own wording, so it brings its language along.
  const takenIn = ({ release, commit }: AcceptedPull) => {
    if (release) return language === "en" ? `Shipped in ${release}` : `随 ${release} 发布`;
    if (commit) return language === "en" ? `Landed as ${commit}` : `以提交 ${commit} 并入`;
    return null;
  };
  const [active, setActive] = useState(latest);
  const [shown, setShown] = useState(latest);
  const position = useSpring(latest.x, markerSpring);
  const markerX = useTransform(position, (x) => `${x * 100}cqw`);
  // The card follows the marker and stops at the rail's ends.
  const cardX = useTransform(position, (x) => `clamp(0px, ${x * 100}cqw - 24px, 100cqw - var(--oss-card))`);

  useEffect(() => {
    const timer = window.setTimeout(() => setShown(active), REST_MS);
    return () => window.clearTimeout(timer);
  }, [active]);

  const select = (pull: AcceptedPull) => {
    setActive(pull);
    if (reduceMotion) position.jump(pull.x);
    else position.set(pull.x);
  };

  return (
    <section className="oss-rail" aria-labelledby="oss-rail-title" style={variables({ "--step": rail.step, "--up": rail.up, "--down": rail.down, "--lanes": lanes.length })}>
      <div className="sub-heading">
        <h2 id="oss-rail-title">采用记录</h2>
        <p data-no-translate><time dateTime={pulls[0].date}>{formatDate(pulls[0].date)}</time> – <time dateTime={latest.date}>{formatDate(latest.date)}</time></p>
      </div>

      <div className="oss-plane">
        <ul className="oss-lanes">
          {lanes.map((lane, laneIndex) => {
            const [owner, name] = lane.name.split("/");
            return (
              <li key={lane.name} data-active={lane.name === active.repository} style={variables({ "--lane": laneIndex })}>
                <div className="oss-repo">
                  <h3 data-no-translate><ExternalLink href={lane.url}>{owner}/<wbr />{name}</ExternalLink></h3>
                  {lane.forkOf ? <p className="oss-fork">{`${lane.forkOf} 的分支`}</p> : null}
                  <p className="oss-repo-stars"><Star size={10} weight="fill" aria-hidden="true" />{formatCount(lane.stars)}<span className="sr-only">颗 star</span></p>
                  <p className="oss-repo-count">{`${lane.pulls.length} 个 PR`}</p>
                </div>
                <ul className="oss-pulls">
                  {lane.pulls.map((pull) => (
                    <li key={pull.number} data-active={pull === active} data-taken-in={takenIn(pull) !== null} style={variables({ "--x": pull.x, "--pull-up": pull.up, "--pull-down": pull.down })}>
                      <a href={pull.url} target="_blank" rel="noreferrer" data-no-translate onPointerEnter={() => select(pull)} onFocus={() => select(pull)}>
                        <i className="oss-line-up" aria-hidden="true" />
                        <i className="oss-line-down" aria-hidden="true" />
                        <span className="oss-pull-title">{pull.title}</span>
                        <span className="oss-pull-meta"><span>#{pull.number}</span> <time dateTime={pull.date}>{formatDate(pull.date)}</time> <span>{changedLines(pull)}</span>{takenIn(pull) ? <> <span>{takenIn(pull)}</span></> : null}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>

        <p className="oss-note" aria-hidden="true"><span>竖线向上是新增行数，向下是删除行数，对数刻度。</span><span>日期之间的空档已压缩。</span><span>空心线：维护者收下代码后直接关闭了 PR。</span></p>
        <div className="oss-axis" aria-hidden="true">
          {rail.days.map(({ date, label, from, to }) => <span className="oss-day" key={date} style={variables({ "--from": from, "--to": to })}>{label}</span>)}
          {rail.months.map(({ label, from }) => <span className="oss-month" key={label} style={variables({ "--from": from })}>{label}</span>)}
          {rail.breaks.map((x) => <span className="oss-break" key={x} style={variables({ "--from": x })} />)}
        </div>

        {/* Repeats the selected link for the eye; the link itself is in the list above. */}
        <div className="oss-readout" aria-hidden="true">
          <motion.span className="oss-marker" style={{ x: markerX }} />
          <motion.a className="oss-card" style={{ x: cardX }} href={shown.url} target="_blank" rel="noreferrer" tabIndex={-1}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                className="oss-card-text"
                key={shown.url}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: reduceMotion ? 0 : 0.18 } }}
                exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.08 } }}
              >
                <span className="oss-card-meta">
                  {shown === latest ? <b>最近采用</b> : null}
                  {[`${shown.repository} #${shown.number}`, formatDate(shown.date), changedLines(shown), takenIn(shown)].filter((part) => part !== null).map((part) => <span data-no-translate key={part}>{part}</span>)}
                </span>
                <strong data-no-translate>{shown.title}</strong>
              </motion.span>
            </AnimatePresence>
            <ArrowUpRight size={15} weight="bold" />
          </motion.a>
        </div>
      </div>
    </section>
  );
}
