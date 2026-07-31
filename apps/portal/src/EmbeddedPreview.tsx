import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ProposalPreview } from "./ProposalPreview.js";
import type {
  DashboardTheme,
  DatasetProfile,
  SiteCode,
  VisualizationProposal,
} from "./lib/data-agent-client.js";

export interface EmbeddedPreviewModel {
  readonly reportTitle: string;
  readonly filename: string;
  readonly style: "corporate" | "editorial" | "minimal" | "bold";
  readonly theme: DashboardTheme;
  readonly siteCode?: SiteCode;
  readonly revision: number;
  readonly profile: DatasetProfile;
  readonly proposals: readonly VisualizationProposal[];
}

export function EmbeddedPreview() {
  const [model, setModel] = useState<EmbeddedPreviewModel>();
  const generatedSite = useRef<HTMLDivElement>(null);
  const siteRoot = useRef<HTMLDivElement>(null);
  const renderedDigest = useRef<string | undefined>(undefined);
  const [, setRenderedCodeRevision] = useState(0);

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return;
      if (event.data === null || typeof event.data !== "object") return;
      const message = event.data as {
        type?: unknown;
        payload?: unknown;
      };
      if (message.type === "vibecode-preview" && message.payload) {
        setModel(message.payload as EmbeddedPreviewModel);
      }
    };
    window.addEventListener("message", receive);
    window.parent.postMessage({ type: "vibecode-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", receive);
  }, []);

  // Report what was actually painted, not merely what was received. The parent
  // may only claim an edit was applied when this digest changes.
  useEffect(() => {
    if (!model) return;
    let cancelled = false;
    let settle: number | undefined;

    const report = () => {
      if (cancelled) return;
      const root = siteRoot.current;
      if (!root) return;
      const digest = renderDigest(root);
      const previous = renderedDigest.current;
      renderedDigest.current = digest;
      window.parent.postMessage(
        {
          type: "vibecode-preview-applied",
          revision: model.revision,
          digest,
          changed: previous !== undefined && previous !== digest,
        },
        window.location.origin,
      );
    };

    // Wait for React to paint and ECharts to complete its first frame.
    const frame = requestAnimationFrame(() => {
      settle = window.setTimeout(report, CHART_SETTLE_MS);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (settle !== undefined) window.clearTimeout(settle);
    };
  }, [model]);

  useLayoutEffect(() => {
    if (!model?.siteCode) return;
    setRenderedCodeRevision((current) => current + 1);
  }, [model?.siteCode, model?.proposals]);

  if (!model) {
    return <div className="embedded-site embedded-site--loading">Loading website preview…</div>;
  }

  const name = model.filename.replace(/\.[^.]+$/u, "").replace(/[-_]+/gu, " ");
  const theme = {
    "--cp-accent": model.theme.accent,
    "--cp-accent-hover": model.theme.primary,
    "--cp-accent-fg": "#ffffff",
    "--cp-bg": model.theme.background,
    "--cp-bg-elevated": model.theme.background,
    "--cp-panel-strong": model.theme.surface,
    "--cp-surface": model.theme.surface,
    "--cp-surface-soft": model.theme.background,
    "--cp-text": model.theme.text,
    "--cp-text-muted": model.theme.muted,
    "--cp-border": model.theme.border,
    "--site-heading-weight": String(model.theme.headingWeight),
    "--site-radius": model.theme.cornerStyle === "square"
      ? "0px"
      : model.theme.cornerStyle === "pill" ? "32px" : "16px",
    "--site-button-radius": model.theme.cornerStyle === "pill"
      ? "999px"
      : model.theme.cornerStyle === "square" ? "0px" : "10px",
    "--site-gap": model.theme.density === "compact"
      ? "0.875rem"
      : model.theme.density === "spacious" ? "1.75rem" : "1.25rem",
    fontFamily: model.theme.fontFamily === "serif"
      ? 'Georgia, "Times New Roman", serif'
      : model.theme.fontFamily === "humanistSans"
        ? '"Arial Nova", "Segoe UI Variable", "Segoe UI", Arial, sans-serif'
        : '"Segoe UI", Aptos, Calibri, sans-serif',
  } as React.CSSProperties;
  if (model.siteCode) {
    const html = sanitizeSiteHtml(model.siteCode.html, model.proposals);
    const css = sanitizeSiteCss(model.siteCode.css);
    return (
      <div
        ref={siteRoot}
        className={[
          "embedded-site",
          "embedded-site--generated",
          `embedded-site--${model.style}`,
        ].join(" ")}
        style={theme}
        data-theme={model.theme.name}
      >
        <style>{css}</style>
        <div ref={generatedSite} dangerouslySetInnerHTML={{ __html: html }} />
        {model.proposals.map((proposal) => {
          const target = generatedSite.current?.querySelector(
            `[data-vibecode-chart="${escapeAttributeSelector(proposal.id)}"]`,
          );
          return target
            ? createPortal(
                <ProposalPreview
                  proposal={proposal}
                  title={proposal.title}
                  profile={model.profile}
                />,
                target,
                proposal.id,
              )
            : null;
        })}
      </div>
    );
  }
  return (
    <div
      ref={siteRoot}
      className={[
        "embedded-site",
        `embedded-site--${model.style}`,
        `embedded-site--nav-${model.theme.navigationStyle}`,
        `embedded-site--hero-${model.theme.heroStyle}`,
      ].join(" ")}
      style={theme}
      data-theme={model.theme.name}
    >
      <header className="embedded-nav">
        <strong>{name}</strong>
        <nav aria-label="Preview navigation">
          <a href="#overview">Overview</a>
          <a href="#insights">Insights</a>
          <a href="#details">Details</a>
        </nav>
      </header>
      <main>
        <section className="embedded-hero" id="overview">
          <div>
            <span>Interactive workforce intelligence</span>
            <h1>{model.reportTitle}</h1>
            <p>
              Explore the workforce measures, cost patterns, and regional trends found in
              the uploaded data.
            </p>
          </div>
          <div className="embedded-stat-grid">
            <span><strong>{model.profile.shape.rows.toLocaleString()}</strong> records</span>
            <span><strong>{model.profile.shape.columns}</strong> fields</span>
            <span><strong>{model.proposals.length}</strong> insights</span>
          </div>
        </section>
        <section className="embedded-content" id="insights">
          <div className="embedded-section-heading">
            <span>Dashboard</span>
            <h2>Key insights</h2>
          </div>
          <div className="embedded-chart-grid">
            {model.proposals.map((proposal) => (
              <article className="embedded-chart-card" key={proposal.id}>
                <button
                  type="button"
                  onClick={() => window.parent.postMessage(
                    { type: "vibecode-select-chart", proposalId: proposal.id },
                    window.location.origin,
                  )}
                >
                  Edit with agent
                </button>
                <ProposalPreview
                  proposal={proposal}
                  title={proposal.title}
                  profile={model.profile}
                />
              </article>
            ))}
          </div>
        </section>
        <section className="embedded-detail" id="details">
          <span>About this report</span>
          <h2>Generated from governed data exploration</h2>
          <p>
            Every chart has an accessible data table and remains editable through the
            Copilot coding agent before application code is submitted for review.
          </p>
        </section>
      </main>
      <footer className="embedded-footer">Generated application preview</footer>
    </div>
  );
}

/** Milliseconds allowed for ECharts to finish its asynchronous first paint. */
const CHART_SETTLE_MS = 120;

/**
 * Produces a stable fingerprint of what the preview actually renders. Used to prove
 * an agent edit reached the screen instead of merely being received by the iframe.
 */
export function renderDigest(root: HTMLElement): string {
  const signatures = Array.from(root.querySelectorAll("[data-render-signature]"))
    .map((element) => element.getAttribute("data-render-signature") ?? "");
  const parts = [
    root.className,
    root.getAttribute("data-theme") ?? "",
    root.getAttribute("style") ?? "",
    signatures.join(";"),
    (root.textContent ?? "").replace(/\s+/gu, " ").trim(),
  ];
  return fnv1a(parts.join("\u0000"));
}

function fnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function sanitizeSiteHtml(
  html: string,
  proposals: readonly VisualizationProposal[],
): string {
  const document = new DOMParser().parseFromString(html, "text/html");
  document.querySelectorAll(
    "script,iframe,object,embed,link,meta,base,form,input,textarea,select",
  ).forEach((element) => element.remove());
  const proposalIds = new Set(proposals.map(({ id }) => id));
  document.body.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (
        name.startsWith("on")
        || ["src", "srcset", "action", "formaction", "style"].includes(name)
        || (name === "href" && !value.startsWith("#"))
      ) {
        element.removeAttribute(attribute.name);
      }
    }
    const chartId = element.getAttribute("data-vibecode-chart");
    if (chartId && !proposalIds.has(chartId)) {
      element.removeAttribute("data-vibecode-chart");
    }
  });
  return document.body.innerHTML;
}

function sanitizeSiteCss(css: string): string {
  return ["@import", "url(", "expression(", "javascript:", "</style", "-moz-binding"]
    .some((value) => css.toLowerCase().includes(value))
    ? ""
    : css;
}

function escapeAttributeSelector(value: string): string {
  return value.replace(/\\/gu, "\\\\").replace(/"/gu, '\\"');
}
