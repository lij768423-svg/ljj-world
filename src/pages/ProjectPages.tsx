import "../styles/projects.css"; // before the component styles below, which build on it
import { ArrowRight } from "@phosphor-icons/react/ArrowRight";
import { ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { AnimatePresence } from "motion/react";
import { Suspense, useEffect, useState } from "react";
import { Link } from "wouter";
import { ProjectHelix, usePhoneLayout } from "../App";
import { ProjectCardLink, ProjectPaper } from "../components/ProjectPaper";
import { type Project, type ProjectPreview, projects } from "../data/projects";

type IndexProject = Project & { preview: ProjectPreview };

// Built once: the helix rebuilds its WebGL scene whenever this array changes identity, and the
// language switch re-renders the route.
const indexProjects: IndexProject[] = projects.map((project) => ({ ...project, preview: project.cardPreview }));

/** Two cards to a row on phones. */
const cardSizes = "(max-width: 767px) calc(50vw - 22px), 320px";

const projectCardPreloads = new Map<string, HTMLImageElement>();

/** Fetches the covers before the visit, once a pointer rests on the link to this page. */
export function preloadProjectCardImages() {
  if (typeof Image === "undefined") return;
  projects.forEach((project) => {
    const preview = project.cardPreview;
    if (projectCardPreloads.has(preview.image)) return;
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    if (preview.srcSet) image.srcset = preview.srcSet;
    if (preview.srcSet) image.sizes = cardSizes;
    image.src = preview.image;
    void image.decode().catch(() => undefined);
    projectCardPreloads.set(preview.image, image);
  });
}

export function ProjectsPage() {
  const isPhone = usePhoneLayout();

  return (
    <section id="projects" className="project-index has-stage-title project-dna-page" aria-labelledby="project-dna-title">
      <div className="project-dna-shell section-shell">
        <header className="project-dna-heading">
          <h1 id="project-dna-title">项目索引</h1>
          <p>{projects.length} 个持续生长的项目</p>
          <Link className="project-dna-link" to="/open-source"><span>开源贡献</span><ArrowRight size={11} weight="bold" aria-hidden="true" /></Link>
        </header>
        {isPhone ? (
          <MobileProjectGrid projects={indexProjects} />
        ) : (
          <Suspense fallback={null}>
            <ProjectHelix projects={indexProjects} />
          </Suspense>
        )}
      </div>
    </section>
  );
}

function MobileProjectGrid({ projects: mobileProjects }: { projects: IndexProject[] }) {
  const [selection, setSelection] = useState<{ project: IndexProject; trigger: HTMLAnchorElement } | null>(null);

  useEffect(() => {
    if (!selection) return;
    document.body.classList.add("project-transition-active");
    return () => document.body.classList.remove("project-transition-active");
  }, [selection]);

  const closePaper = () => {
    const trigger = selection?.trigger;
    setSelection(null);
    window.requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
  };

  return (
    <div className={`index-items project-cloud project-helix project-cloud-count-${mobileProjects.length}`} data-reduced-motion="true">
      <div className="project-helix-nodes" role="list">
        {mobileProjects.map((project) => (
          <article className="index-item helix-node" data-project-id={project.id} role="listitem" key={project.id}>
            <ProjectCardLink project={project} onOpen={(trigger) => setSelection({ project, trigger })}>
              <div className="project-card-kinetic">
                <div className="project-card-float">
                  <div className={`project-card-surface helix-poster-card project-card-${project.category}`}>
                    <div className="project-card-media">
                      <img
                        className={project.preview.fit === "contain" ? "is-contain" : ""}
                        src={project.preview.image}
                        srcSet={project.preview.srcSet}
                        sizes={cardSizes}
                        alt=""
                        width={project.preview.width}
                        height={project.preview.height}
                        loading="eager"
                        decoding="async"
                        style={{ objectPosition: project.preview.position }}
                      />
                    </div>
                    <div className="helix-poster-caption">
                      <span>{project.kind}</span>
                      <div>
                        <h2>{project.title}</h2>
                        <ArrowUpRight size={16} weight="bold" aria-hidden="true" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </ProjectCardLink>
          </article>
        ))}
      </div>
      <AnimatePresence>
        {selection ? (
          <ProjectPaper key={selection.project.id} project={selection.project} entry={{ from: "bottom" }} onClose={closePaper} />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
