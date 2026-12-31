import { ArrowLeft } from "@phosphor-icons/react/ArrowLeft";
import { ArrowRight } from "@phosphor-icons/react/ArrowRight";
import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { Link } from "wouter";
import { ExternalLink } from "../App";
import { useGitHub } from "../lib/liveGitHub";
import { describeResume, email, type Text } from "../data/resume";
import { usePortfolioLanguage } from "../i18n/PortfolioLanguage";
import "./SubPage.css";
import "./ResumePage.css";

export function ResumePage() {
  const { language } = usePortfolioLanguage();
  const resume = describeResume(useGitHub());
  // The data has both languages, so the DOM translator leaves the page alone.
  const t = (text: Text) => (typeof text === "string" ? text : text[language]);
  const heading = (zh: string, en: string) => t({ zh, en });

  return (
    <div className="sub-page resume-page" data-no-translate>
      <div className="sub-sheet resume-sheet section-shell">
        <div className="about-console-field" aria-hidden="true">
          <span className="about-field-track about-field-track-top" />
          <span className="about-field-track about-field-track-bottom" />
          <span className="about-field-pulse about-field-pulse-top" />
        </div>
        <div className="about-console-topline">
          <span className="about-topline-index" aria-hidden="true">01 / RESUME</span>
          <span className="about-topline-rule" aria-hidden="true" />
          <Link className="sub-back" to="/about"><ArrowLeft size={11} weight="bold" aria-hidden="true" /><span>{heading("关于", "About")}</span></Link>
          <button className="resume-print" type="button" onClick={() => window.print()}>{heading("打印 / 存为 PDF", "Print / save as PDF")}</button>
        </div>

        <header className="resume-lead">
          <div>
            <h1>{t(resume.name)}</h1>
            <p>{t(resume.role)}</p>
          </div>
          <dl className="resume-contact">
            <div><dt>{heading("教育", "Education")}</dt><dd>{t(resume.education.school)}<span>{t(resume.education.detail)}</span></dd></div>
            <div><dt>{heading("邮箱", "Email")}</dt><dd><a href={`mailto:${email}`}>{email}</a></dd></div>
            <div><dt>GitHub</dt><dd><ExternalLink href="https://github.com/lij768423-svg">lij768423-svg</ExternalLink></dd></div>
          </dl>
        </header>

        <div className="resume-body">
          <section className="resume-open-source" aria-labelledby="resume-open-source">
            <div className="sub-heading"><h2 id="resume-open-source">{heading("开源贡献", "Open source")}</h2></div>
            <p className="resume-claim">{t(resume.openSource.claim).split(/(\d[\d,]*)/).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))}<span className="sr-only">{heading("：", ": ")}</span></p>
            <p>{t(resume.openSource.detail)}</p>
            <p className="resume-links"><Link to="/open-source">{heading("查看每一条 PR", "See every pull request")}<ArrowRight size={11} weight="bold" aria-hidden="true" /></Link></p>
          </section>

          <section className="resume-projects" aria-labelledby="resume-projects">
            <div className="sub-heading"><h2 id="resume-projects">{heading("项目经历", "Projects")}</h2></div>
            <ul>
              {resume.projects.map((project) => (
                <li key={project.id}>
                  <div className="resume-project-head">
                    <h3>{t(project.name)}</h3>
                    <p>{t(project.period)}</p>
                    <p>{t(project.kind)}</p>
                  </div>
                  <div>
                    <ul>{project.points.map((point) => <li key={point.en}>{t(point)}</li>)}</ul>
                    <div className="resume-project-foot">
                      <p className="resume-stack">{project.stack}</p>
                      <p className="resume-links">
                        {project.links.map(({ label, href }) => (
                          <ExternalLink key={href} href={href}>{t(label)}<ArrowUpRight size={11} weight="bold" aria-hidden="true" /></ExternalLink>
                        ))}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <div className="resume-side">
            <section aria-labelledby="resume-skills">
              <div className="sub-heading"><h2 id="resume-skills">{heading("技术能力", "Skills")}</h2></div>
              {resume.skills.map(({ name, detail }) => (
                <div className="resume-skill" key={name.en}><h3>{t(name)}</h3><p>{t(detail)}</p></div>
              ))}
            </section>
            <section aria-labelledby="resume-papers">
              <div className="sub-heading"><h2 id="resume-papers">{heading("论文", "Papers")}</h2></div>
              <p>{t(resume.papers)}</p>
            </section>
            <section aria-labelledby="resume-awards">
              <div className="sub-heading"><h2 id="resume-awards">{heading("竞赛", "Competitions")}</h2></div>
              {resume.awards.map((award) => <p key={award.en}>{t(award)}</p>)}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
