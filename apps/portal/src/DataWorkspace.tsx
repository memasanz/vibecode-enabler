import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import type { EChartsOption } from "@vibecode/charts";
import {
  generateDashboardFiles,
  type DashboardComponent,
  type DashboardSpec,
  type DashboardTheme,
  type GeneratedFile,
} from "@vibecode/ui-composer";

import {
  DataAgentClient,
  DataAgentRequestError,
  type DashboardAgentContext,
  type DatasetProfile,
  type DashboardTheme as AgentDashboardTheme,
  type SiteCode,
  type UploadResult,
  type VisualizationProposal,
} from "./lib/data-agent-client.js";
import type { EmbeddedPreviewModel } from "./EmbeddedPreview.js";

interface DataWorkspaceProps {
  readonly onContinue: (files: readonly GeneratedFile[]) => void;
}

interface Message {
  readonly role: "agent" | "user";
  readonly text: string;
}

const client = new DataAgentClient();
const THEME_PRESETS: Readonly<Record<
  "corporate" | "editorial" | "minimal" | "bold",
  DashboardTheme
>> = {
  corporate: {
    name: "Corporate",
    primary: "#0b2438",
    accent: "#d3154f",
    background: "#f7f4ef",
    surface: "#ffffff",
    text: "#162735",
    muted: "#56656f",
    border: "#d7d9da",
    fontFamily: "sans",
    headingWeight: 700,
    cornerStyle: "rounded",
    navigationStyle: "surface",
    heroStyle: "surface",
    density: "comfortable",
  },
  editorial: {
    name: "Editorial",
    primary: "#222222",
    accent: "#9b2c2c",
    background: "#f8f5ef",
    surface: "#fffdf8",
    text: "#26221e",
    muted: "#6c6259",
    border: "#d8d0c5",
    fontFamily: "serif",
    headingWeight: 500,
    cornerStyle: "square",
    navigationStyle: "surface",
    heroStyle: "surface",
    density: "spacious",
  },
  minimal: {
    name: "Minimal",
    primary: "#202124",
    accent: "#2463eb",
    background: "#ffffff",
    surface: "#ffffff",
    text: "#202124",
    muted: "#687078",
    border: "#e2e5e8",
    fontFamily: "sans",
    headingWeight: 500,
    cornerStyle: "square",
    navigationStyle: "surface",
    heroStyle: "surface",
    density: "compact",
  },
  bold: {
    name: "Bold",
    primary: "#15123b",
    accent: "#7c3aed",
    background: "#f4f0ff",
    surface: "#ffffff",
    text: "#211b3a",
    muted: "#655d7a",
    border: "#cfc5ea",
    fontFamily: "sans",
    headingWeight: 700,
    cornerStyle: "pill",
    navigationStyle: "brand",
    heroStyle: "brand",
    density: "spacious",
  },
};

export function DataWorkspace({ onContinue }: DataWorkspaceProps) {
  const [upload, setUpload] = useState<UploadResult>();
  const [sourceFile, setSourceFile] = useState<File>();
  const [messages, setMessages] = useState<readonly Message[]>([{
    role: "agent",
    text: "Upload Excel, CSV, JSON, or JSON Lines data. I will profile it, flag sensitive fields, and propose explainable visualizations.",
  }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [worksheet, setWorksheet] = useState("");
  const [error, setError] = useState("");
  const [decisions, setDecisions] = useState<Readonly<Record<string, "accepted" | "edited" | "rejected">>>({});
  const [editedTitles, setEditedTitles] = useState<Readonly<Record<string, string>>>({});
  const [previewId, setPreviewId] = useState<string>();
  const [draftProposalIds, setDraftProposalIds] = useState<readonly string[]>([]);
  const [proposalOptions, setProposalOptions] = useState<
    Readonly<Record<string, Readonly<Record<string, unknown>>>>
  >({});
  const [showProposals, setShowProposals] = useState(false);
  const [agentScope, setAgentScope] = useState<"dashboard" | "chart">("dashboard");
  const [reportTitle, setReportTitle] = useState("Customer performance report");
  const [pendingChartTitleId, setPendingChartTitleId] = useState<string>();
  const [siteStyle, setSiteStyle] = useState<
    "corporate" | "editorial" | "minimal" | "bold"
  >("corporate");
  const [siteTheme, setSiteTheme] = useState<DashboardTheme>(THEME_PRESETS.corporate);
  const [siteCode, setSiteCode] = useState<SiteCode>();
  const [previewRevision, setPreviewRevision] = useState(0);
  const [agentStatus, setAgentStatus] = useState("Ready");
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const pendingPreview = useRef<
    { readonly revision: number; readonly summary: string } | undefined
  >(undefined);
  const uploadFile = async (file: File) => {
    setBusy(true);
    setAgentStatus("Copilot is reasoning…");
    setError("");
    setSourceFile(file);
    setUploadStatus(`Uploading and profiling ${file.name}...`);
    try {
      const result = await client.upload(
        file,
        upload?.workspaceId,
        file.name.toLowerCase().endsWith(".xlsx") ? worksheet : undefined,
      );
      setUpload(result);
      setDecisions({});
      setPreviewId(result.proposals[0]?.id);
      setProposalOptions({});
      setDraftProposalIds(
        result.proposals
          .filter((proposal) => proposal.visualization !== "table")
          .slice(0, 4)
          .map((proposal) => proposal.id),
      );
      setMessages((current) => [...current, {
        role: "agent",
        text: `Profiled ${result.profile.shape.rows.toLocaleString()} rows and ${result.profile.shape.columns} fields. I prepared ${result.proposals.length} visualization proposals.`,
      }]);
      setUploadStatus(
        `Loaded ${file.name}: ${result.profile.shape.rows.toLocaleString()} rows, `
        + `${result.profile.shape.columns} fields, and ${result.proposals.length} proposals.`,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed.");
      setUploadStatus("");
    } finally {
      setBusy(false);
    }
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !upload || busy) return;
    const pendingTitleProposal = pendingChartTitleId
      ? upload.proposals.find((proposal) => proposal.id === pendingChartTitleId)
      : undefined;
    const chartTitleIntent = parseChartTitleIntent(message);
    const visualEdit = interpretVisualEdit(
      message,
      upload.proposals,
      draftProposalIds,
      previewId,
      agentScope,
      proposalOptions,
    );
    const chartChange = chooseChartReplacement(
      upload.proposals,
      draftProposalIds,
      message,
      previewId,
    );
    setDraft("");
    setBusy(true);
    setError("");
    setMessages((current) => [...current, { role: "user", text: message }, { role: "agent", text: "" }]);
    if (pendingTitleProposal) {
      const title = cleanRequestedTitle(message);
      applyProposalTitle(
        pendingTitleProposal,
        title,
        setEditedTitles,
        setProposalOptions,
      );
      setPendingChartTitleId(undefined);
      setMessages((current) => replacePendingAgent(
        current,
        `I changed the chart title to “${title}”.`,
      ));
      setAgentStatus("Preview updated");
      setBusy(false);
      return;
    }
    if (chartTitleIntent.recognized) {
      const target = preview;
      if (!target) {
        setMessages((current) => replacePendingAgent(
          current,
          "Select a chart first, then ask me to add or change its title.",
        ));
      } else if (chartTitleIntent.title) {
        applyProposalTitle(
          target,
          chartTitleIntent.title,
          setEditedTitles,
          setProposalOptions,
        );
        setMessages((current) => replacePendingAgent(
          current,
          `I changed the selected chart title to “${chartTitleIntent.title}”.`,
        ));
      } else {
        setPendingChartTitleId(target.id);
        setMessages((current) => replacePendingAgent(
          current,
          `What title should I use for “${editedTitles[target.id] ?? target.title}”?`,
        ));
      }
      setAgentStatus(
        target && (chartTitleIntent.title || pendingChartTitleId)
          ? "Preview updated"
          : "Waiting for a title",
      );
      setBusy(false);
      return;
    }
    if (visualEdit) {
      if (visualEdit.options) {
        setProposalOptions((current) => ({ ...current, ...visualEdit.options }));
      }
      if (visualEdit.removeId) {
        setDraftProposalIds((current) => current.filter((id) => id !== visualEdit.removeId));
        setAgentScope("dashboard");
      }
      if (visualEdit.reportTitle) setReportTitle(visualEdit.reportTitle);
      if (visualEdit.siteStyle) {
        setSiteStyle(visualEdit.siteStyle);
        setSiteTheme(THEME_PRESETS[visualEdit.siteStyle]);
      }
      setMessages((current) => replacePendingAgent(current, visualEdit.response));
      setAgentStatus("Preview updated");
      setBusy(false);
      return;
    }
    if (chartChange.recognized) {
      if (chartChange.target && chartChange.alternative) {
        setDraftProposalIds((current) => current.map((id) => (
          id === chartChange.target?.id ? chartChange.alternative?.id ?? id : id
        )).filter((id, index, values) => values.indexOf(id) === index));
        setPreviewId(chartChange.alternative.id);
        setMessages((current) => replacePendingAgent(
          current,
          `I replaced “${chartChange.target?.title}” with “${chartChange.alternative?.title}” `
          + "in the draft report. You can preview, accept, or ask for another chart type.",
        ));
        setAgentStatus("Preview updated");
      } else {
        setMessages((current) => replacePendingAgent(
          current,
          "I could not find another safe visualization for that field. Try naming a chart type such as bar, line, scatter, KPI, or histogram.",
        ));
        setAgentStatus("No preview change was available");
      }
      setBusy(false);
      return;
    }

    const streamResponse = async (target: UploadResult): Promise<boolean> => {
      let patchApplied = false;
      const dashboard: DashboardAgentContext = {
        title: reportTitle,
        style: siteStyle,
        theme: siteTheme,
        scope: agentScope,
        ...(previewId && { selected_proposal_id: previewId }),
        active_proposal_ids: draftProposalIds,
        ...(siteCode && { site_code: siteCode }),
      };
      for await (const item of client.chat(
        target.workspaceId,
        target.datasetId,
        message,
        dashboard,
      )) {
        if (item.event === "delta") {
          const delta = typeof item.data === "string"
            ? item.data
            : String((item.data as { content?: unknown }).content ?? "");
          if (delta) {
            setMessages((current) => appendPendingAgent(current, delta));
          }
        } else if (item.event === "error") {
          const detail = item.data as { message?: unknown };
          throw new Error(
            typeof detail?.message === "string" ? detail.message : "Agent request failed.",
          );
        } else if (item.event === "proposal") {
          setAgentStatus("Applying code changes…");
          const appliedOperations = applyDashboardAgentPatch(
            item.data,
            target.proposals,
            setReportTitle,
            setDraftProposalIds,
            setEditedTitles,
            setProposalOptions,
            setPreviewId,
            setSiteStyle,
            setSiteTheme,
            setSiteCode,
          );
          if (appliedOperations === 0) {
            setMessages((current) => appendPendingAgent(
              current,
              "\n\nThe agent returned no supported code changes, so the preview was not changed.",
            ));
            setAgentStatus("No supported preview changes were returned");
            continue;
          }
          patchApplied = true;
          const summary = item.data !== null
            && typeof item.data === "object"
            && !Array.isArray(item.data)
            && typeof (item.data as { summary?: unknown }).summary === "string"
            ? (item.data as { summary: string }).summary
            : "I updated the generated dashboard.";
          setPreviewRevision((current) => {
            const revision = current + 1;
            pendingPreview.current = { revision, summary };
            return revision;
          });
          setAgentStatus("Rendering generated code…");
        }
      }
      return patchApplied;
    };
    try {
      const patchApplied = await streamResponse(upload);
      if (isEditRequest(message) && !patchApplied) {
        setMessages((current) => appendPendingAgent(
          current,
          "\n\nNo code edit was returned, so the preview was not changed.",
        ));
        setAgentStatus("No preview changes were returned");
      } else if (!patchApplied) {
        setAgentStatus("Response complete");
      }
    } catch (caught) {
      let failure: unknown = caught;
      if (
        caught instanceof DataAgentRequestError
        && [401, 404].includes(caught.status)
        && sourceFile
      ) {
        try {
          client.resetSession();
          setMessages((current) => replacePendingAgent(
            current,
            "The local data session restarted. Reconnecting to your uploaded file... ",
          ));
          const restored = await client.upload(
            sourceFile,
            upload.workspaceId,
            sourceFile.name.toLowerCase().endsWith(".xlsx") ? worksheet : undefined,
          );
          setUpload(restored);
          setUploadStatus(
            `Reconnected ${sourceFile.name}: ${restored.profile.shape.rows.toLocaleString()} rows, `
            + `${restored.profile.shape.columns} fields.`,
          );
          const patchApplied = await streamResponse(restored);
          if (isEditRequest(message) && !patchApplied) {
            setMessages((current) => appendPendingAgent(
              current,
              "\n\nNo code edit was returned, so the preview was not changed.",
            ));
            setAgentStatus("No preview changes were returned");
          }
          failure = undefined;
        } catch (recoveryError) {
          failure = recoveryError;
        }
      }
      if (failure) {
        const detail = failure instanceof TypeError && /failed to fetch/iu.test(failure.message)
          ? "The local data service could not be reached. Your report changes are still preserved; retry after the service reconnects."
          : failure instanceof Error ? failure.message : "Agent request failed.";
        setError(detail);
        setMessages((current) => replacePendingAgent(
          current,
          `I could not complete that request: ${detail}`,
        ));
        setAgentStatus("Agent request failed");
      }
    } finally {
      setBusy(false);
    }
  };

  const decide = async (
    proposal: VisualizationProposal,
    decision: "accepted" | "rejected",
  ) => {
    if (!upload) return;
    setError("");
    try {
      await client.decideProposal(upload.workspaceId, upload.datasetId, proposal.id, decision);
      setDecisions((current) => ({ ...current, [proposal.id]: decision }));
      if (decision === "accepted") setPreviewId(proposal.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Decision could not be saved.");
    }
  };

  const saveEdit = async (proposal: VisualizationProposal) => {
    if (!upload) return;
    const title = (editedTitles[proposal.id] ?? proposal.title).trim();
    if (!title) return;
    setError("");
    try {
      await client.decideProposal(
        upload.workspaceId,
        upload.datasetId,
        proposal.id,
        "edited",
        { title },
      );
      setDecisions((current) => ({ ...current, [proposal.id]: "edited" }));
      setPreviewId(proposal.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Proposal edit could not be saved.");
    }
  };

  const effectiveProposal = (proposal: VisualizationProposal): VisualizationProposal => (
    withEffectiveChartMetadata({
      ...proposal,
      title: editedTitles[proposal.id] ?? proposal.title,
      echarts_options: proposalOptions[proposal.id] ?? proposal.echarts_options,
    })
  );
  const preview = upload?.proposals.find((proposal) => proposal.id === previewId);
  const suggestedProposals = draftProposalIds
    .map((id) => upload?.proposals.find((proposal) => proposal.id === id))
    .filter((proposal): proposal is VisualizationProposal => proposal !== undefined)
    .map(effectiveProposal);
  const reportProposals = preview && !suggestedProposals.some((proposal) => proposal.id === preview.id)
      ? [effectiveProposal(preview), ...suggestedProposals]
      : suggestedProposals;
  const generatedFiles = upload
    ? buildGeneratedFiles(
        upload,
        editedTitles,
        proposalOptions,
        draftProposalIds,
        reportTitle,
        siteStyle,
        siteTheme,
      )
    : [];
  const previewModel: EmbeddedPreviewModel | undefined = upload
    ? {
        reportTitle,
        filename: upload.filename,
        style: siteStyle,
        theme: siteTheme,
        ...(siteCode && { siteCode }),
        revision: previewRevision,
        profile: upload.profile,
        proposals: reportProposals,
      }
    : undefined;

  const sendPreviewModel = () => {
    if (!previewModel) return;
    previewFrame.current?.contentWindow?.postMessage(
      { type: "vibecode-preview", payload: previewModel },
      window.location.origin,
    );
  };

  useEffect(() => {
    sendPreviewModel();
  }, [previewModel]);

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return;
      if (event.data === null || typeof event.data !== "object") return;
      const message = event.data as {
        type?: unknown;
        proposalId?: unknown;
        revision?: unknown;
        changed?: unknown;
      };
      if (message.type === "vibecode-preview-ready") {
        sendPreviewModel();
      } else if (
        message.type === "vibecode-preview-applied"
        && typeof message.revision === "number"
        && pendingPreview.current?.revision === message.revision
      ) {
        const { summary } = pendingPreview.current;
        pendingPreview.current = undefined;
        // Only claim success when the iframe proves its rendered output changed.
        const rendered = message.changed === true;
        setMessages((current) => appendPendingAgent(
          current,
          `${current.at(-1)?.text ? "\n\n" : ""}${rendered
            ? `✓ Applied to preview: ${summary}`
            : `⚠ No visible change in the preview for: ${summary}. The website rendered`
              + " identically, so the edit had no effect on what you see."}`,
        ));
        setAgentStatus(rendered ? "Preview updated" : "Preview unchanged");
      } else if (
        message.type === "vibecode-select-chart"
        && typeof message.proposalId === "string"
      ) {
        setPreviewId(message.proposalId);
        setAgentScope("chart");
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [previewModel]);

  return (
    <div className="workspace-shell">
      <header className="workspace-header">
        <div>
          <span className="eyebrow">Agentic data workspace</span>
          <h1>Explore data and compose a governed application</h1>
        </div>
        <div className="workspace-header__actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => setShowProposals((current) => !current)}
          >
            {showProposals ? "Hide suggestions" : `Review suggestions (${upload?.proposals.length ?? 0})`}
          </button>
          <button type="button" onClick={() => onContinue(generatedFiles)}>
            Continue to hosting
          </button>
        </div>
      </header>

      <nav className="flow-steps" aria-label="Application workflow">
        <span className="active"><b>1</b> Explore data</span>
        <span><b>2</b> Choose hosting</span>
        <span><b>3</b> Review and generate PR</span>
      </nav>

      {error ? <div className="workspace-error" role="alert">{error}</div> : null}
      {uploadStatus ? <div className="workspace-status" role="status">{uploadStatus}</div> : null}

      <div className={`workspace-grid${showProposals ? " workspace-grid--drawer" : ""}`}>
        <aside className="workspace-pane dataset-pane" aria-label="Dataset explorer">
          <div className="pane-heading">
            <div><span className="eyebrow">Source</span><h2>Dataset</h2></div>
          </div>
          <label className="worksheet-field">
            <span>Excel worksheet (optional)</span>
            <input
              value={worksheet}
              onChange={(event) => setWorksheet(event.target.value)}
              placeholder="Defaults to first visible worksheet"
              disabled={busy}
            />
          </label>
          <div className="drop-zone">
            <strong>
              {busy
                ? "Uploading and profiling..."
                : upload ? "Replace the current dataset" : "Choose a bounded data file"}
            </strong>
            <input
              className="dataset-file-input"
              type="file"
              accept=".xlsx,.csv,.json,.jsonl,.ndjson,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/json"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.currentTarget.value = "";
                if (file) void uploadFile(file);
              }}
            />
            <span>Excel, CSV, JSON, or JSON Lines. Sensitive sample values are redacted.</span>
          </div>
          {upload ? <DatasetExplorer upload={upload} /> : null}
        </aside>

        <main className="workspace-pane report-pane">
          <div className="pane-heading">
            <div><span className="eyebrow">Report canvas</span><h2>{reportTitle}</h2></div>
            <span className="report-state">Live draft</span>
          </div>
          <div className="report-canvas">
            {upload ? (
              <div className="preview-browser">
                <div className="preview-browser__bar">
                  <span className="preview-browser__dots" aria-hidden="true">● ● ●</span>
                  <span>https://preview.vibecode.local</span>
                  <strong>{reportProposals.length} components</strong>
                </div>
                <iframe
                  ref={previewFrame}
                  title="Generated website preview"
                  src="/?embedded-preview=1"
                  onLoad={sendPreviewModel}
                  sandbox="allow-scripts allow-same-origin"
                />
              </div>
            ) : (
              <div className="report-empty">
                <span className="eyebrow">Report preview</span>
                <h3>Your generated report will appear here</h3>
                <p>Choose a data file to profile it and assemble a responsive dashboard draft.</p>
              </div>
            )}
            <section className="report-chat" aria-label="Conversational editor">
              <div className="agent-editor__heading">
                <div>
                  <span className="eyebrow">Copilot coding agent</span>
                  <h3>Tell the agent what to change</h3>
                  <span className="agent-status" role="status">{agentStatus}</span>
                </div>
                <div className="agent-scope" aria-label="Editing scope">
                  <button
                    type="button"
                    className={agentScope === "dashboard" ? "active" : ""}
                    onClick={() => setAgentScope("dashboard")}
                  >
                    Entire dashboard
                  </button>
                  <button
                    type="button"
                    className={agentScope === "chart" ? "active" : ""}
                    onClick={() => setAgentScope("chart")}
                    disabled={!preview}
                  >
                    {preview ? `Selected: ${editedTitles[preview.id] ?? preview.title}` : "Select a chart"}
                  </button>
                </div>
              </div>
              <div className="message-list" aria-live="polite">
                {messages.map((message, index) => (
                  <div className={`message message--${message.role}`} key={`${message.role}-${index}`}>
                    <strong>{message.role === "agent" ? "Copilot" : "You"}</strong>
                    <p>{message.text || (busy ? "Thinking..." : "")}</p>
                  </div>
                ))}
              </div>
              <form className="chat-form" onSubmit={(event) => void send(event)}>
                <label className="visually-hidden" htmlFor="agent-message">Ask about the dataset</label>
                <textarea
                  id="agent-message"
                  rows={2}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={upload
                    ? agentScope === "dashboard"
                      ? "Try: Change all charts to red, rename the dashboard, or simplify the layout..."
                      : "Try: Make this a bar chart, change it to red, or remove this chart..."
                    : "Upload data to begin"}
                  disabled={!upload || busy}
                />
                <button type="submit" disabled={!upload || busy || !draft.trim()}>Send</button>
              </form>
              <details className="agent-history">
                <summary>Conversation history</summary>
                <p>Changes are applied to the live canvas and carried into generated application files.</p>
              </details>
            </section>
          </div>
        </main>

        {showProposals ? <aside className="workspace-pane proposal-pane" aria-label="Visualization proposals">
          <div className="pane-heading">
            <div><span className="eyebrow">Canvas</span><h2>Proposals</h2></div>
            <span className="proposal-count">{upload?.proposals.length ?? 0}</span>
          </div>
          <div className="proposal-list">
            {upload?.proposals.map((proposal) => (
              <article className={`proposal-card proposal-card--${decisions[proposal.id] ?? "pending"}`} key={proposal.id}>
                <div className="proposal-card__meta">
                  <span>{proposal.visualization}</span>
                  <span>{Math.round(proposal.confidence * 100)}% confidence</span>
                </div>
                <h3>{proposal.title}</h3>
                <p>{proposal.rationale[0]}</p>
                {proposal.warnings[0] ? <small>{proposal.warnings[0]}</small> : null}
                <div className="proposal-card__actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setPreviewId(proposal.id);
                      setAgentScope("chart");
                    }}
                  >
                    Comment on chart
                  </button>
                  <button type="button" onClick={() => {
                    setDraftProposalIds((current) => (
                      current.includes(proposal.id) ? current : [...current, proposal.id]
                    ));
                    void decide(proposal, "accepted");
                  }}>
                    Show in report
                  </button>
                  <button type="button" className="secondary-button" onClick={() => {
                    setDraftProposalIds((current) => current.filter((id) => id !== proposal.id));
                    void decide(proposal, "rejected");
                  }}>
                    Hide
                  </button>
                </div>
                <details className="proposal-edit">
                  <summary>Advanced settings</summary>
                  <label>
                    <span>Title</span>
                    <input
                      value={editedTitles[proposal.id] ?? proposal.title}
                      onChange={(event) => setEditedTitles((current) => ({
                        ...current,
                        [proposal.id]: event.target.value,
                      }))}
                    />
                  </label>
                  <button type="button" onClick={() => void saveEdit(proposal)}>Save edit</button>
                </details>
              </article>
            )) ?? <p className="empty-state">Agent proposals will appear here after profiling.</p>}
          </div>
        </aside> : null}
      </div>
    </div>
  );
}

function appendPendingAgent(messages: readonly Message[], delta: string): readonly Message[] {
  const next = [...messages];
  const last = next.at(-1);
  if (last?.role === "agent") {
    next[next.length - 1] = { ...last, text: last.text + delta };
  }
  return next;
}

function isEditRequest(message: string): boolean {
  return /\b(add|build|change|convert|create|delete|edit|hide|make|remove|rename|replace|skin|style|switch|theme|turn|update)\b/iu.test(
    message,
  );
}

function replacePendingAgent(messages: readonly Message[], text: string): readonly Message[] {
  const next = [...messages];
  const last = next.at(-1);
  if (last?.role === "agent") {
    next[next.length - 1] = { ...last, text };
  }
  return next;
}

interface ChartReplacement {
  readonly recognized: boolean;
  readonly target?: VisualizationProposal;
  readonly alternative?: VisualizationProposal;
}

interface ChartTitleIntent {
  readonly recognized: boolean;
  readonly title?: string;
}

function applyDashboardAgentPatch(
  value: unknown,
  proposals: readonly VisualizationProposal[],
  setReportTitle: Dispatch<SetStateAction<string>>,
  setProposalIds: Dispatch<SetStateAction<readonly string[]>>,
  setTitles: Dispatch<SetStateAction<Readonly<Record<string, string>>>>,
  setOptions: Dispatch<SetStateAction<
    Readonly<Record<string, Readonly<Record<string, unknown>>>>
  >>,
  setPreviewId: Dispatch<SetStateAction<string | undefined>>,
  setSiteStyle: Dispatch<SetStateAction<
    "corporate" | "editorial" | "minimal" | "bold"
  >>,
  setSiteTheme: Dispatch<SetStateAction<DashboardTheme>>,
  setSiteCode: Dispatch<SetStateAction<SiteCode | undefined>>,
): number {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return 0;
  const operations = (value as { operations?: unknown }).operations;
  if (!Array.isArray(operations)) return 0;
  const hasCustomTheme = operations.some((item) => (
    item !== null
    && typeof item === "object"
    && !Array.isArray(item)
    && (item as { action?: unknown }).action === "set_site_theme"
    && readDashboardTheme((item as { theme?: unknown }).theme) !== undefined
  ));
  let applied = 0;
  for (const item of operations.slice(0, 8)) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const operation = item as {
      action?: unknown;
      proposal_id?: unknown;
      value?: unknown;
    };
    if (typeof operation.action !== "string" || typeof operation.value !== "string") {
      continue;
    }
    const operationValue = operation.value;
    const proposalId = typeof operation.proposal_id === "string"
      ? operation.proposal_id
      : undefined;
    if (operation.action === "set_report_title") {
      setReportTitle(cleanRequestedTitle(operationValue));
      applied += 1;
    } else if (
      operation.action === "set_site_style"
      && ["corporate", "editorial", "minimal", "bold"].includes(operationValue)
    ) {
      setSiteStyle(operationValue as "corporate" | "editorial" | "minimal" | "bold");
      if (!hasCustomTheme) {
        setSiteTheme(THEME_PRESETS[
          operationValue as "corporate" | "editorial" | "minimal" | "bold"
        ]);
      }
      applied += 1;
    } else if (operation.action === "set_site_theme") {
      const theme = readDashboardTheme((item as { theme?: unknown }).theme);
      if (theme) {
        setSiteTheme(theme);
        applied += 1;
      }
    } else if (operation.action === "set_site_code") {
      const code = readSiteCode((item as { site_code?: unknown }).site_code);
      if (code) {
        setSiteCode(code);
        applied += 1;
      }
    } else if (operation.action === "set_chart_title" && proposalId) {
      const proposal = proposals.find((candidate) => candidate.id === proposalId);
      if (proposal) {
        applyProposalTitle(
          proposal,
          cleanRequestedTitle(operationValue),
          setTitles,
          setOptions,
        );
        setPreviewId(proposal.id);
        applied += 1;
      }
    } else if (operation.action === "set_chart_color" && proposalId) {
      const proposal = proposals.find((candidate) => candidate.id === proposalId);
      if (proposal) {
        setProposalIds((current) => (
          current.includes(proposal.id) ? current : [proposal.id, ...current]
        ));
        setOptions((current) => ({
          ...current,
          [proposal.id]: applyChartColor(
            current[proposal.id] ?? proposal.echarts_options,
            operationValue,
          ),
        }));
        setPreviewId(proposal.id);
        applied += 1;
      }
    } else if (operation.action === "set_chart_type" && proposalId) {
      const proposal = proposals.find((candidate) => candidate.id === proposalId);
      if (proposal) {
        setProposalIds((current) => (
          current.includes(proposal.id) ? current : [proposal.id, ...current]
        ));
        setOptions((current) => ({
          ...current,
          [proposal.id]: applyChartType(
            current[proposal.id] ?? proposal.echarts_options,
            operationValue,
          ),
        }));
        setPreviewId(proposal.id);
        applied += 1;
      }
    } else if (operation.action === "remove_chart" && proposalId) {
      setProposalIds((current) => current.filter((id) => id !== proposalId));
      applied += 1;
    } else if (operation.action === "add_proposal") {
      const id = proposalId ?? operationValue;
      if (proposals.some((proposal) => proposal.id === id)) {
        setProposalIds((current) => current.includes(id) ? current : [...current, id]);
        applied += 1;
      }
    }
  }
  return applied;
}

function readSiteCode(value: unknown): SiteCode | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const code = value as { html?: unknown; css?: unknown };
  if (
    typeof code.html !== "string"
    || code.html.trim().length === 0
    || code.html.length > 50_000
    || typeof code.css !== "string"
    || code.css.length > 50_000
  ) {
    return undefined;
  }
  const combined = `${code.html}\n${code.css}`.toLowerCase();
  if (
    ["<script", "<iframe", "<object", "<embed", "javascript:", "@import", "expression(", "url("]
      .some((item) => combined.includes(item))
  ) {
    return undefined;
  }
  return { html: code.html, css: code.css };
}

function readDashboardTheme(value: unknown): DashboardTheme | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const theme = value as Partial<AgentDashboardTheme>;
  const colors = [
    theme.primary,
    theme.accent,
    theme.background,
    theme.surface,
    theme.text,
    theme.muted,
    theme.border,
  ];
  if (
    typeof theme.name !== "string"
    || theme.name.trim().length === 0
    || !colors.every((color) => typeof color === "string" && /^#[0-9a-f]{6}$/iu.test(color))
    || !["sans", "serif", "humanistSans"].includes(theme.fontFamily ?? "")
    || ![400, 500, 600, 700].includes(theme.headingWeight ?? 0)
    || !["square", "rounded", "pill"].includes(theme.cornerStyle ?? "")
    || !["surface", "brand"].includes(theme.navigationStyle ?? "")
    || !["surface", "brand"].includes(theme.heroStyle ?? "")
    || !["compact", "comfortable", "spacious"].includes(theme.density ?? "")
  ) {
    return undefined;
  }
  return {
    name: theme.name.trim().slice(0, 100),
    primary: theme.primary!,
    accent: theme.accent!,
    background: theme.background!,
    surface: theme.surface!,
    text: theme.text!,
    muted: theme.muted!,
    border: theme.border!,
    fontFamily: theme.fontFamily!,
    headingWeight: theme.headingWeight!,
    cornerStyle: theme.cornerStyle!,
    navigationStyle: theme.navigationStyle!,
    heroStyle: theme.heroStyle!,
    density: theme.density!,
  };
}

function parseChartTitleIntent(message: string): ChartTitleIntent {
  const recognized = /\b(?:add|change|update|rename|give)\b.*\btitle\b/iu.test(message)
    || /\btitle\b.*\b(?:chart|graph|visual)\b/iu.test(message);
  if (!recognized) return { recognized: false };
  const quoted = message.match(/[“"]([^”"]{1,100})[”"]/u)?.[1]?.trim();
  const explicit = message.match(
    /\b(?:rename|change|update)\b.*\btitle\b\s+(?:to|as)\s+(.+?)[.!?]*$/iu,
  )?.[1]?.trim();
  const colon = message.match(/\btitle\b\s*:\s*(.+?)[.!?]*$/iu)?.[1]?.trim();
  const candidate = quoted ?? explicit ?? colon;
  return {
    recognized: true,
    ...(candidate && !/^(?:the|this|that)\s+(?:chart|graph|visual)$/iu.test(candidate)
      ? { title: cleanRequestedTitle(candidate) }
      : {}),
  };
}

function cleanRequestedTitle(value: string): string {
  return value
    .trim()
    .replace(/^[“"'`]+|[”"'`.!?]+$/gu, "")
    .slice(0, 100);
}

function applyProposalTitle(
  proposal: VisualizationProposal,
  title: string,
  setTitles: Dispatch<SetStateAction<Readonly<Record<string, string>>>>,
  setOptions: Dispatch<SetStateAction<
    Readonly<Record<string, Readonly<Record<string, unknown>>>>
  >>,
): void {
  setTitles((current) => ({ ...current, [proposal.id]: title }));
  setOptions((current) => {
    const option = current[proposal.id] ?? proposal.echarts_options;
    const currentTitle = option.title !== null
      && typeof option.title === "object"
      && !Array.isArray(option.title)
      ? option.title as Readonly<Record<string, unknown>>
      : {};
    return {
      ...current,
      [proposal.id]: {
        ...option,
        title: { ...currentTitle, text: title },
      },
    };
  });
}

interface VisualEdit {
  readonly response: string;
  readonly options?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly removeId?: string;
  readonly reportTitle?: string;
  readonly siteStyle?: "corporate" | "editorial" | "minimal" | "bold";
}

function interpretVisualEdit(
  message: string,
  proposals: readonly VisualizationProposal[],
  currentIds: readonly string[],
  previewId: string | undefined,
  scope: "dashboard" | "chart",
  currentOptions: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
): VisualEdit | undefined {
  const normalized = message.toLowerCase();
  const rename = message.match(
    /\b(?:rename|change)\s+(?:the\s+)?(?:dashboard|report)(?:\s+title)?\s+(?:to\s+)?["“]?([^"”]+)["”]?[.!?]*$/iu,
  );
  if (rename?.[1]?.trim()) {
    const title = rename[1].trim();
    return { response: `I renamed the report to “${title}”.`, reportTitle: title };
  }

  const requestedStyle = ["corporate", "editorial", "minimal", "bold"].find((style) => (
    normalized.includes(style)
  )) as "corporate" | "editorial" | "minimal" | "bold" | undefined;
  if (
    requestedStyle
    && /\b(style|theme|look|design|website|site)\b/u.test(normalized)
  ) {
    return {
      response: `I changed the website preview to the ${requestedStyle} style.`,
      siteStyle: requestedStyle,
    };
  }

  if (
    previewId
    && scope === "chart"
    && /\b(remove|delete|hide)\b/u.test(normalized)
    && /\b(chart|visual|graph|it|this)\b/u.test(normalized)
  ) {
    const proposal = proposals.find((item) => item.id === previewId);
    return {
      response: `I removed “${proposal?.title ?? "the selected chart"}” from the draft report.`,
      removeId: previewId,
    };
  }

  const requestedType = ["line", "bar", "scatter"].find((type) => (
    new RegExp(`\\b${type}(?:\\s+plot|\\s+chart)?\\b`, "u").test(normalized)
  ));
  if (
    requestedType
    && previewId
    && /\b(change|convert|make|switch|turn)\b/u.test(normalized)
  ) {
    const proposal = proposals.find((item) => item.id === previewId);
    if (!proposal) return undefined;
    return {
      response: `I changed “${proposal.title}” to a ${requestedType} chart while preserving its data and position.`,
      options: {
        [proposal.id]: applyChartType(
          currentOptions[proposal.id] ?? proposal.echarts_options,
          requestedType,
        ),
      },
    };
  }

  const colors: Readonly<Record<string, string>> = {
    red: "#c62828",
    orange: "#ef6c00",
    yellow: "#f9a825",
    green: "#2e7d32",
    teal: "#00796b",
    blue: "#1565c0",
    purple: "#6a1b9a",
    pink: "#ad1457",
    gray: "#546e7a",
    grey: "#546e7a",
    black: "#212121",
  };
  const colorName = Object.keys(colors).find((name) => (
    new RegExp(`\\b${name}\\b`, "u").test(normalized)
  ));
  const hex = message.match(/#[0-9a-f]{6}\b/iu)?.[0];
  const color = hex ?? (colorName ? colors[colorName] : undefined);
  if (
    color
    && /\b(color|colour|palette|theme|red|orange|yellow|green|teal|blue|purple|pink|gray|grey|black)\b/u.test(normalized)
  ) {
    const dashboardWide = scope === "dashboard"
      || /\b(all|every|dashboard|overall|charts|visuals|graphs)\b/u.test(normalized);
    const targetIds = dashboardWide ? currentIds : previewId ? [previewId] : [];
    if (targetIds.length === 0) {
      return { response: "Select a chart first, or switch the editing scope to the entire dashboard." };
    }
    const options = Object.fromEntries(targetIds.flatMap((id) => {
      const proposal = proposals.find((item) => item.id === id);
      if (!proposal) return [];
      return [[id, applyChartColor(currentOptions[id] ?? proposal.echarts_options, color)]];
    }));
    return {
      response: dashboardWide
        ? `I updated the report palette to ${colorName ?? color}.`
        : `I changed the selected chart to ${colorName ?? color}.`,
      options,
    };
  }
  return undefined;
}

function applyChartColor(
  source: Readonly<Record<string, unknown>>,
  color: string,
): Readonly<Record<string, unknown>> {
  const series = Array.isArray(source.series)
    ? source.series.map((item) => {
        if (item === null || typeof item !== "object" || Array.isArray(item)) return item;
        const record = item as Readonly<Record<string, unknown>>;
        const itemStyle = record.itemStyle !== null
          && typeof record.itemStyle === "object"
          && !Array.isArray(record.itemStyle)
          ? record.itemStyle as Readonly<Record<string, unknown>>
          : {};
        return { ...record, itemStyle: { ...itemStyle, color } };
      })
    : source.series;
  const visualMap = source.visualMap !== null
    && typeof source.visualMap === "object"
    && !Array.isArray(source.visualMap)
    ? {
        ...(source.visualMap as Readonly<Record<string, unknown>>),
        inRange: { color: ["#f7e1e1", color] },
      }
    : source.visualMap;
  return {
    ...source,
    color: [color],
    ...(series !== undefined && { series }),
    ...(visualMap !== undefined && { visualMap }),
  };
}

function applyChartType(
  source: Readonly<Record<string, unknown>>,
  chartType: string,
): Readonly<Record<string, unknown>> {
  const normalized = chartType.toLowerCase();
  if (!["line", "bar", "scatter"].includes(normalized)) return source;
  const series = Array.isArray(source.series)
    ? source.series.map((item) => (
        item !== null && typeof item === "object" && !Array.isArray(item)
          ? {
              ...(item as Readonly<Record<string, unknown>>),
              type: normalized,
              smooth: normalized === "line",
            }
          : item
      ))
    : source.series;
  return {
    ...source,
    ...(series !== undefined && { series }),
  };
}

function chooseChartReplacement(
  proposals: readonly VisualizationProposal[],
  currentIds: readonly string[],
  message: string,
  previewId: string | undefined,
): ChartReplacement {
  const normalized = message.toLowerCase();
  const recognized = /\b(change|replace|different|another|instead|don't like|do not like)\b/u.test(normalized)
    && /\b(chart|visual|graph|plot|kpi|histogram)\b/u.test(normalized);
  if (!recognized) return { recognized: false };

  const current = currentIds
    .map((id) => proposals.find((proposal) => proposal.id === id))
    .filter((proposal): proposal is VisualizationProposal => proposal !== undefined);
  const preview = current.find((proposal) => proposal.id === previewId);
  const target = preview ?? [...current].sort((left, right) => (
    proposalMessageScore(right, normalized) - proposalMessageScore(left, normalized)
  ))[0];
  if (!target) return { recognized: true };

  const desiredKind = [
    "bar",
    "line",
    "scatter",
    "heatmap",
    "histogram",
    "kpi",
    "funnel",
  ].find((kind) => normalized.includes(kind));
  const targetFields = new Set(
    Object.values(target.fields).filter((value): value is string => typeof value === "string"),
  );
  const alternatives = proposals.filter((proposal) => (
    proposal.visualization !== "table"
    && proposal.id !== target.id
    && (
      desiredKind
        ? proposal.visualization === desiredKind
        : !currentIds.includes(proposal.id)
    )
  ));
  const alternative = [...alternatives].sort((left, right) => {
    const score = (proposal: VisualizationProposal) => {
      const sharedFields = Object.values(proposal.fields)
        .filter((value): value is string => typeof value === "string")
        .filter((field) => targetFields.has(field)).length;
      return sharedFields * 10
        + (desiredKind === proposal.visualization ? 20 : 0)
        + proposal.confidence;
    };
    return score(right) - score(left);
  })[0];
  return { recognized: true, target, ...(alternative && { alternative }) };
}

function proposalMessageScore(proposal: VisualizationProposal, message: string): number {
  const terms = [
    proposal.title,
    ...Object.values(proposal.fields).filter((value): value is string => typeof value === "string"),
  ]
    .flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/u))
    .filter((value) => value.length > 2);
  return terms.reduce((score, term) => score + (message.includes(term) ? 1 : 0), 0);
}

function buildGeneratedFiles(
  upload: UploadResult,
  editedTitles: Readonly<Record<string, string>>,
  proposalOptions: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  draftProposalIds: readonly string[],
  reportTitle: string,
  siteStyle: "corporate" | "editorial" | "minimal" | "bold",
  siteTheme: DashboardTheme,
): readonly GeneratedFile[] {
  const selected = draftProposalIds
    .map((id) => upload.proposals.find((proposal) => proposal.id === id))
    .filter((proposal): proposal is VisualizationProposal => proposal !== undefined)
    .map((proposal) => withEffectiveChartMetadata({
      ...proposal,
      echarts_options: proposalOptions[proposal.id] ?? proposal.echarts_options,
    }));
  if (selected.length === 0) return [];

  const components: DashboardComponent[] = selected.map((proposal, index) => {
    const id = safeId(proposal.id, index);
    const fields = [...new Set(
      Object.values(proposal.fields).filter((value): value is string => typeof value === "string"),
    )];
    const columns = fields.length > 0
      ? fields
      : upload.profile.fields
          .map((field) => field.name)
          .filter((value): value is string => typeof value === "string")
          .slice(0, 6);
    const rows = upload.profile.sample_rows.map((row) => columns.map((column) => {
      const value = row[column];
      return typeof value === "string" || typeof value === "number" || value === null
        ? value
        : value === undefined ? null : String(value);
    }));
    const table = {
      caption: `Accessible sample data for ${editedTitles[proposal.id] ?? proposal.title}`,
      columns,
      rows,
    };
    const base = {
      id,
      title: editedTitles[proposal.id] ?? proposal.title,
      description: proposal.rationale.join(" "),
      position: {
        column: index % 2 === 0 ? 1 : 7,
        row: Math.floor(index / 2) * 3 + 1,
        columnSpan: 6,
        rowSpan: 3,
      },
      binding: { queryId: `query-${id}` },
    } as const;
    return proposal.visualization === "table"
      ? { ...base, kind: "table", table }
      : {
          ...base,
          kind: "chart",
          option: proposal.echarts_options as EChartsOption,
          table,
        };
  });
  const spec: DashboardSpec = {
    schemaVersion: "1.0",
    id: "data-workspace-dashboard",
    title: reportTitle,
    description: `Generated from ${upload.filename} after explicit proposal approval.`,
    theme: {
      ...siteTheme,
      name: `${siteTheme.name} (${siteStyle} layout)`,
    },
    columns: 12,
    components,
  };
  return generateDashboardFiles(spec, "src/generated/data-workspace");
}

function withEffectiveChartMetadata(
  proposal: VisualizationProposal,
): VisualizationProposal {
  const chartType = readChartType(proposal.echarts_options);
  if (!chartType || chartType === proposal.visualization) return proposal;
  const updateText = (text: string): string => text.replace(
    /\b(?:line|bar|scatter)(?:\s+chart|plot)?\b/iu,
    `${chartType[0]?.toUpperCase() ?? ""}${chartType.slice(1)} chart`,
  );
  return {
    ...proposal,
    visualization: chartType,
    rationale: proposal.rationale.map(updateText),
    accessibility: {
      ...proposal.accessibility,
      ...(proposal.accessibility.summary && {
        summary: updateText(proposal.accessibility.summary),
      }),
    },
  };
}

function readChartType(
  option: Readonly<Record<string, unknown>>,
): "line" | "bar" | "scatter" | undefined {
  const series = Array.isArray(option.series) ? option.series[0] : undefined;
  if (series === null || typeof series !== "object" || Array.isArray(series)) return undefined;
  const type = (series as Readonly<Record<string, unknown>>).type;
  return type === "line" || type === "bar" || type === "scatter" ? type : undefined;
}

function safeId(value: string, index: number): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 54);
  return `${normalized || "component"}-${index + 1}`;
}

function DatasetExplorer({ upload }: { readonly upload: UploadResult }) {
  const profile: DatasetProfile = upload.profile;
  return (
    <>
      <div className="dataset-summary">
        <strong>{upload.filename}</strong>
        <span>{profile.shape.rows.toLocaleString()} rows · {profile.shape.columns} fields</span>
      </div>
      {profile.privacy_warnings.length > 0 ? (
        <div className="privacy-banner">{profile.privacy_warnings.length} privacy warning(s); samples are redacted.</div>
      ) : null}
      <div className="field-list">
        {profile.fields.map((field, index) => (
          <div className="field-row" key={String(field.name ?? index)}>
            <strong>{String(field.name ?? `Field ${index + 1}`)}</strong>
            <span>{String(field.inferred_type ?? "unknown")}</span>
          </div>
        ))}
      </div>
      <details>
        <summary>Redacted sample</summary>
        <pre>{JSON.stringify(profile.sample_rows, null, 2)}</pre>
      </details>
    </>
  );
}
