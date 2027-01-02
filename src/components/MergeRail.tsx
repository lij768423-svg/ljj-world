import { ArrowLeft } from "@phosphor-icons/react/ArrowLeft";
import { ArrowRight } from "@phosphor-icons/react/ArrowRight";
import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { CaretDown } from "@phosphor-icons/react/CaretDown";
import { Star } from "@phosphor-icons/react/Star";
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect, useState, type CSSProperties } from "react";
import { ExternalLink } from "../App";
import { formatCount, formatDate, type AcceptedPull, type GitHubData } from "../data/github";
import { usePortfolioLanguage, type PortfolioLanguage } from "../i18n/PortfolioLanguage";

// Critically damped, and quick: the marker answers the pointer. A new target bends the running move.
const markerSpring = { stiffness: 340, damping: 37 };
// The words wait until the pointer rests on one pull request, so a sweep along the rail does not flash
// every title it passes.
const REST_MS = 90;
// The best-known repositories get a lane each. The rest share the last one until it is opened.
const LANES_SHOWN = 8;
// An opened repository in the list lists this many before it asks.
const PULLS_SHOWN = 6;

export const changedLines = ({ additions, deletions }: AcceptedPull) => `+${formatCount(additions)} −${formatCount(deletions)}`;
const variables = (values: Record<string, number>) => values as CSSProperties;

/** Where the code went, as far as it is known. Sits next to GitHub's own wording, so it brings its language along. */
export function whereItWent({ takenIn, version, commit }: AcceptedPull, language: PortfolioLanguage) {
  const en = language === "en";
  const parts = [];
  if (version) parts.push(en ? `Shipped in ${version}` : `随 ${version} 发布`);
  else if (commit) parts.push(en ? `Landed as ${commit}` : `以提交 ${commit} 并入`);
  if (takenIn) parts.push(en ? "Taken in, then closed" : "收下后关闭");
  return parts;
}

type Lane = GitHubData["lanes"][number];
type Row = { key: string; lane: Lane | null; pulls: AcceptedPull[]; repositories: number };

// One list for every reader: a phone and a screen reader get it as it is, repository by repository, and
// wide screens with a pointer lay the same links out as lines on a time rail (OpenSourcePage.css).
export function MergeRail({ github: { pulls, lanes, rail } }: { github: GitHubData }) {
  const reduceMotion = useReducedMotion();
  const { language } = usePortfolioLanguage();
  const say = (zh: string, en: string) => (language === "en" ? en : zh);
  const [stretch, setStretch] = useState(0);
  const [allLanes, setAllLanes] = useState(false);
  const [opened, setOpened] = useState<Record<string, "some" | "all">>({});
  const newest = pulls[pulls.length - 1];
  const [active, setActive] = useState(newest);
  const [shown, setShown] = useState(newest);
  const position = useSpring(newest.x, markerSpring);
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
  const turnTo = (next: number) => {
    const last = pulls.filter((pull) => pull.stretch === next).at(-1)!;
    setStretch(next);
    setActive(last);
    setShown(last);
    position.jump(last.x);
  };

  const axis = rail.stretches[stretch];
  const visible = pulls.filter((pull) => pull.stretch === stretch);
  // A single repository left over takes no more room than the row that would hide it.
  const folds = lanes.length > LANES_SHOWN + 1;
  const kept = folds && !allLanes ? lanes.slice(0, LANES_SHOWN) : lanes;
  const rest = lanes.slice(kept.length);
  const rows: Row[] = kept.map((lane) => ({ key: lane.name, lane, pulls: lane.pulls, repositories: 1 }));
  if (rest.length) {
    const names = new Set(rest.map(({ name }) => name));
    rows.push({ key: "rest", lane: null, pulls: pulls.filter(({ repository }) => names.has(repository)).reverse(), repositories: rest.length });
  }

  return (
    <section className="oss-rail" aria-labelledby="oss-rail-title" style={variables({ "--step": axis.step, "--up": rail.up, "--down": rail.down, "--lanes": rows.length })}>
      <div className="sub-heading">
        <h2 id="oss-rail-title" data-no-translate>{say("给了哪些项目", "Where they went")}</h2>
        <div className="oss-range" data-no-translate>
          {rail.stretches.length > 1 ? (
            <span className="oss-pager">
              <button type="button" onClick={() => turnTo(stretch + 1)} disabled={stretch === rail.stretches.length - 1}><ArrowLeft size={11} weight="bold" aria-hidden="true" />{say("较早", "Earlier")}</button>
              <button type="button" onClick={() => turnTo(stretch - 1)} disabled={stretch === 0}>{say("较近", "Later")}<ArrowRight size={11} weight="bold" aria-hidden="true" /></button>
            </span>
          ) : null}
          <p className="oss-range-shown"><time dateTime={visible[0].date}>{formatDate(visible[0].date)}</time> – <time dateTime={visible[visible.length - 1].date}>{formatDate(visible[visible.length - 1].date)}</time></p>
        </div>
      </div>

      <div className="oss-plane">
        <ul className="oss-lanes">
          {rows.map(({ key, lane, pulls: rowPulls, repositories }, rowIndex) => {
            const [owner, name] = lane?.name.split("/") ?? [];
            const open = opened[key];
            const listId = `oss-pulls-${rowIndex}`;
            const count = say(`${rowPulls.length} 个 PR`, rowPulls.length === 1 ? "1 PR" : `${rowPulls.length} PRs`);
            return (
              <li key={key} data-active={rowPulls.includes(active)} data-open={open ?? "no"} style={variables({ "--lane": rowIndex })}>
                <div className="oss-repo">
                  {lane
                    ? <h3 data-no-translate><ExternalLink href={lane.url}>{owner}/<wbr />{name}</ExternalLink></h3>
                    : <h3 data-no-translate><button type="button" className="oss-unfold" onClick={() => setAllLanes(true)}>{say(`另外 ${repositories} 个仓库`, `${repositories} more repositories`)}<CaretDown size={10} weight="bold" aria-hidden="true" /></button></h3>}
                  {lane?.forkOf || lane?.movedTo ? (
                    <p className="oss-fork">
                      {lane.forkOf ? <span>{`${lane.forkOf} 的分支`}</span> : null}
                      {lane.forkOf && lane.movedTo ? " " : null}
                      {lane.movedTo ? <span className="oss-moved" data-no-translate>{say(`已归档，开发移到 ${lane.movedTo}`, `Archived, moved to ${lane.movedTo}`)}</span> : null}
                    </p>
                  ) : null}
                  {lane ? <p className="oss-repo-stars"><Star size={10} weight="fill" aria-hidden="true" />{formatCount(lane.stars)}<span className="sr-only">颗 star</span></p> : null}
                  <p className="oss-repo-count" data-no-translate>{count}</p>
                  <button
                    type="button"
                    className="oss-toggle"
                    data-no-translate
                    aria-expanded={Boolean(open)}
                    aria-controls={listId}
                    aria-label={say(`${lane?.name ?? "其他仓库"} 的 ${count}`, `${count} in ${lane?.name ?? "other repositories"}`)}
                    onClick={() => setOpened(({ [key]: current, ...others }) => (current ? others : { ...others, [key]: "some" }))}
                  >
                    {count}<CaretDown size={11} weight="bold" aria-hidden="true" />
                  </button>
                </div>
                <ul className="oss-pulls" id={listId}>
                  {rowPulls.map((pull) => (
                    <li
                      key={pull.url}
                      data-active={pull === active}
                      data-taken-in={pull.takenIn}
                      data-elsewhere={pull.stretch !== stretch}
                      style={variables({ "--x": pull.x, "--pull-up": pull.up, "--pull-down": pull.down })}
                    >
                      <a href={pull.url} target="_blank" rel="noreferrer" data-no-translate onPointerEnter={() => select(pull)} onFocus={() => select(pull)}>
                        <i className="oss-line-up" aria-hidden="true" />
                        <i className="oss-line-down" aria-hidden="true" />
                        <span className="oss-pull-title">{pull.title}</span>
                        <span className="oss-pull-meta">
                          <span>{lane ? "" : pull.repository}#{pull.number}</span> <time dateTime={pull.date}>{formatDate(pull.date)}</time> <span>{changedLines(pull)}</span>
                          {whereItWent(pull, language).map((part) => <span key={part}> {part}</span>)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
                {rowPulls.length > PULLS_SHOWN && open === "some" ? (
                  <button type="button" className="oss-rest" data-no-translate onClick={() => setOpened((current) => ({ ...current, [key]: "all" }))}>
                    {say(`显示其余 ${rowPulls.length - PULLS_SHOWN} 个`, `Show the other ${rowPulls.length - PULLS_SHOWN}`)}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>

        <p className="oss-note" aria-hidden="true"><span>竖线向上是新增行数，向下是删除行数，对数刻度。</span><span>日期之间的空档已压缩。</span><span>空心线：维护者收下代码后直接关闭了 PR。</span></p>
        <div className="oss-axis" aria-hidden="true">
          {axis.days.map(({ date, label, from, to }) => <span className="oss-day" key={date} style={variables({ "--from": from, "--to": to })}>{label}</span>)}
          {axis.months.map(({ label, from }) => <span className="oss-month" key={label} style={variables({ "--from": from })}>{label}</span>)}
          {axis.breaks.map((x) => <span className="oss-break" key={x} style={variables({ "--from": x })} />)}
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
                  {[`${shown.repository} #${shown.number}`, formatDate(shown.date), changedLines(shown), ...whereItWent(shown, language)].map((part) => <span data-no-translate key={part}>{part}</span>)}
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
