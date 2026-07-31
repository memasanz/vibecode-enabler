export interface DatasetProfile {
  readonly shape: { readonly rows: number; readonly columns: number };
  readonly fields: readonly Readonly<Record<string, unknown>>[];
  readonly sample_rows: readonly Readonly<Record<string, unknown>>[];
  readonly privacy_warnings: readonly Readonly<Record<string, unknown>>[];
  readonly quality_findings: readonly Readonly<Record<string, unknown>>[];
}

export interface VisualizationProposal {
  readonly id: string;
  readonly title: string;
  readonly visualization: string;
  readonly confidence: number;
  readonly rationale: readonly string[];
  readonly warnings: readonly string[];
  readonly fields: Readonly<Record<string, unknown>>;
  readonly echarts_options: Readonly<Record<string, unknown>>;
  readonly accessibility: {
    readonly summary?: string;
  };
  readonly composer: Readonly<Record<string, unknown>>;
}

export interface UploadResult {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly datasetId: string;
  readonly filename: string;
  readonly profile: DatasetProfile;
  readonly proposals: readonly VisualizationProposal[];
}

export interface ChatEvent {
  readonly event: "delta" | "proposal" | "done" | "error";
  readonly data: unknown;
}

export interface DashboardAgentContext {
  readonly title: string;
  readonly style: "corporate" | "editorial" | "minimal" | "bold";
  readonly theme: DashboardTheme;
  readonly scope: "dashboard" | "chart";
  readonly selected_proposal_id?: string;
  readonly active_proposal_ids: readonly string[];
  readonly site_code?: SiteCode;
}

export interface DashboardTheme {
  readonly name: string;
  readonly primary: string;
  readonly accent: string;
  readonly background: string;
  readonly surface: string;
  readonly text: string;
  readonly muted: string;
  readonly border: string;
  readonly fontFamily: "sans" | "serif" | "humanistSans";
  readonly headingWeight: 400 | 500 | 600 | 700;
  readonly cornerStyle: "square" | "rounded" | "pill";
  readonly navigationStyle: "surface" | "brand";
  readonly heroStyle: "surface" | "brand";
  readonly density: "compact" | "comfortable" | "spacious";
}

export interface SiteCode {
  readonly html: string;
  readonly css: string;
}

export class DataAgentRequestError extends Error {
  public constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "DataAgentRequestError";
  }
}

export class DataAgentClient {
  private session: {
    readonly workspaceId: string;
    readonly sessionId: string;
    readonly accessToken: string;
  } | undefined;

  public constructor(
    private readonly endpoint =
      (import.meta.env.VITE_DATA_AGENT_API_URL as string | undefined) ??
      (
        typeof window !== "undefined"
          ? window.location.origin
          : "http://127.0.0.1:8000"
      ),
  ) {}

  public async upload(
    file: File,
    workspaceId = "portal-workspace",
    worksheet?: string,
  ): Promise<UploadResult> {
    let session = await this.ensureSession(workspaceId);
    const form = new FormData();
    form.append("file", file);
    if (worksheet?.trim()) form.append("worksheet", worksheet.trim());
    let base = this.sessionBase(session);
    let response = await fetch(`${base}/datasets`, {
      method: "POST",
      headers: this.authHeaders(session),
      body: form,
    });
    if (response.status === 401) {
      this.session = undefined;
      session = await this.ensureSession(workspaceId);
      base = this.sessionBase(session);
      response = await fetch(`${base}/datasets`, {
        method: "POST",
        headers: this.authHeaders(session),
        body: form,
      });
    }
    if (!response.ok) throw await this.requestError(response, `Upload failed (${response.status}).`);
    const uploaded = await response.json() as {
      dataset_id: string;
    };
    const [profileResponse, proposalsResponse] = await Promise.all([
      fetch(`${base}/datasets/${uploaded.dataset_id}/profile`, {
        headers: this.authHeaders(session),
      }),
      fetch(`${base}/datasets/${uploaded.dataset_id}/proposals`, {
        headers: this.authHeaders(session),
      }),
    ]);
    if (!profileResponse.ok || !proposalsResponse.ok) {
      throw new DataAgentRequestError(
        "The dataset uploaded, but its analysis results could not be loaded.",
        !profileResponse.ok ? profileResponse.status : proposalsResponse.status,
      );
    }
    const profile = await profileResponse.json() as DatasetProfile;
    const proposals = await proposalsResponse.json() as {
      proposals: readonly VisualizationProposal[];
    };
    return {
      workspaceId: session.workspaceId,
      sessionId: session.sessionId,
      datasetId: uploaded.dataset_id,
      filename: file.name,
      profile,
      proposals: proposals.proposals,
    };
  }

  public async *chat(
    workspaceId: string,
    datasetId: string,
    message: string,
    dashboard?: DashboardAgentContext,
  ): AsyncGenerator<ChatEvent> {
    let session = await this.ensureSession(workspaceId);
    const request = () => fetch(`${this.sessionBase(session)}/chat`, {
      method: "POST",
      headers: {
        ...this.authHeaders(session),
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        dataset_id: datasetId,
        message,
        ...(dashboard && { dashboard }),
      }),
    });
    let response = await request();
    if (response.status === 401) {
      this.session = undefined;
      session = await this.ensureSession(workspaceId);
      response = await request();
    }
    if (!response.ok || !response.body) {
      throw await this.requestError(response, `Chat failed (${response.status}).`);
    }

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        const event = block.match(/^event:\s*(.+)$/mu)?.[1] as ChatEvent["event"] | undefined;
        const data = block.match(/^data:\s*(.+)$/mu)?.[1];
        if (event && data) yield { event, data: JSON.parse(data) as unknown };
      }
    }
  }

  public async decideProposal(
    workspaceId: string,
    datasetId: string,
    proposalId: string,
    decision: "accepted" | "edited" | "rejected",
    edits?: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    let session = await this.ensureSession(workspaceId);
    const request = () => fetch(
      `${this.sessionBase(session)}/datasets/${datasetId}/proposals/${proposalId}`,
      {
        method: "PATCH",
        headers: { ...this.authHeaders(session), "Content-Type": "application/json" },
        body: JSON.stringify({ decision, ...(edits && { edits }) }),
      },
    );
    let response = await request();
    if (response.status === 401) {
      this.session = undefined;
      session = await this.ensureSession(workspaceId);
      response = await request();
    }
    if (!response.ok) {
      throw await this.requestError(response, "Could not save proposal decision.");
    }
  }

  public resetSession(): void {
    this.session = undefined;
  }

  private async ensureSession(workspaceId: string) {
    if (this.session?.workspaceId === workspaceId) return this.session;
    const response = await fetch(`${this.endpoint}/v1/workspaces/${workspaceId}/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error(await response.text() || "Could not create a data session.");
    const created = await response.json() as {
      workspace_id: string;
      session_id: string;
      access_token: string;
    };
    this.session = {
      workspaceId: created.workspace_id,
      sessionId: created.session_id,
      accessToken: created.access_token,
    };
    return this.session;
  }

  private sessionBase(session: NonNullable<DataAgentClient["session"]>): string {
    return `${this.endpoint}/v1/workspaces/${session.workspaceId}/sessions/${session.sessionId}`;
  }

  private authHeaders(session: NonNullable<DataAgentClient["session"]>): Record<string, string> {
    return { "X-Session-Token": session.accessToken };
  }

  private async requestError(response: Response, fallback: string): Promise<DataAgentRequestError> {
    const body = await response.text();
    let message = body || fallback;
    if (body) {
      try {
        const parsed = JSON.parse(body) as { detail?: unknown };
        if (typeof parsed.detail === "string") {
          message = parsed.detail;
        } else if (Array.isArray(parsed.detail)) {
          const details = parsed.detail.flatMap((item) => (
            item !== null
            && typeof item === "object"
            && typeof (item as { msg?: unknown }).msg === "string"
              ? [(item as { msg: string }).msg]
              : []
          ));
          message = details.length > 0
            ? `The agent request was not accepted: ${details.join("; ")}`
            : fallback;
        }
      } catch {
        // Preserve non-JSON service errors.
      }
    }
    return new DataAgentRequestError(message, response.status);
  }
}
