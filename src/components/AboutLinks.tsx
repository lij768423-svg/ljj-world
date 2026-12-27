import { ArrowRight } from "@phosphor-icons/react/ArrowRight";
import { EnvelopeSimple } from "@phosphor-icons/react/EnvelopeSimple";
import { GitPullRequest } from "@phosphor-icons/react/GitPullRequest";
import { IdentificationCard } from "@phosphor-icons/react/IdentificationCard";
import { Link } from "wouter";
import { useGitHub } from "../lib/liveGitHub";
import { email } from "../data/resume";

/** The pages under /about and the way to write to me, below the portrait. */
export function AboutLinks() {
  const { pulls } = useGitHub();
  return (
    <nav className="about-console-links" aria-label="简历、开源贡献和邮箱">
      <Link to="/resume">
        <IdentificationCard size={20} weight="duotone" aria-hidden="true" />
        <span>简历</span>
        <strong>项目、论文、技能</strong>
        <ArrowRight size={13} weight="bold" aria-hidden="true" />
      </Link>
      <Link to="/open-source">
        <GitPullRequest size={20} weight="duotone" aria-hidden="true" />
        <span>开源贡献</span>
        <strong>{`${pulls.length} 个被采用的 PR`}</strong>
        <ArrowRight size={13} weight="bold" aria-hidden="true" />
      </Link>
      <a href={`mailto:${email}`}>
        <EnvelopeSimple size={20} weight="duotone" aria-hidden="true" />
        <span>邮箱</span>
        <strong data-no-translate>{email}</strong>
      </a>
    </nav>
  );
}
