import { afterEach, describe, expect, it, vi } from "vitest";

import { DataAgentClient } from "./data-agent-client.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("data agent client", () => {
  it("creates an isolated session and uploads a selected Excel worksheet", async () => {
    const responses = [
      new Response(JSON.stringify({
        workspace_id: "portal-workspace",
        session_id: "ses_12345678",
        access_token: "secret-session-token",
      }), { status: 201 }),
      new Response(JSON.stringify({ dataset_id: "dat_12345678" }), { status: 201 }),
      new Response(JSON.stringify({
        shape: { rows: 2, columns: 2 },
        fields: [],
        sample_rows: [],
        privacy_warnings: [],
        quality_findings: [],
      }), { status: 200 }),
      new Response(JSON.stringify({ proposals: [] }), { status: 200 }),
      new Response(JSON.stringify({ state: "edited" }), { status: 200 }),
    ];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => responses.shift() ?? new Response(null, { status: 500 }),
    );
    const file = new File(["xlsx-bytes"], "sales.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const client = new DataAgentClient("http://127.0.0.1:8000");
    const result = await client.upload(
      file,
      "portal-workspace",
      "Detail",
    );

    expect(result.datasetId).toBe("dat_12345678");
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://127.0.0.1:8000/v1/workspaces/portal-workspace/sessions",
    );
    const uploadRequest = fetchMock.mock.calls[1]?.[1];
    expect(uploadRequest?.headers).toEqual({ "X-Session-Token": "secret-session-token" });
    expect(uploadRequest?.body).toBeInstanceOf(FormData);
    expect((uploadRequest?.body as FormData).get("worksheet")).toBe("Detail");

    await client.decideProposal(
      "portal-workspace",
      "dat_12345678",
      "line-month-revenue",
      "edited",
      { title: "Monthly revenue" },
    );
    const editRequest = fetchMock.mock.calls[4]?.[1];
    expect(JSON.parse(String(editRequest?.body))).toEqual({
      decision: "edited",
      edits: { title: "Monthly revenue" },
    });
  });

  it("parses content-bearing SSE deltas from the agent", async () => {
      const fetchMock = vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response(JSON.stringify({
          workspace_id: "portal-workspace",
          session_id: "ses_12345678",
          access_token: "secret-session-token",
        }), { status: 201 }))
        .mockResolvedValueOnce(new Response(
          'event: delta\ndata: {"content":"Revenue is trending up."}\n\n'
          + 'event: done\ndata: {"session_id":"ses_12345678"}\n\n',
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        ));

      const events = [];
      for await (const event of new DataAgentClient("http://127.0.0.1:8000").chat(
        "portal-workspace",
        "dat_12345678",
        "What changed?",
      )) {
        events.push(event);
      }

      expect(events).toEqual([
        { event: "delta", data: { content: "Revenue is trending up." } },
        { event: "done", data: { session_id: "ses_12345678" } },
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("recreates an expired session once before retrying an upload", async () => {
      const responses = [
        new Response(JSON.stringify({
          workspace_id: "portal-workspace",
          session_id: "ses_expired1",
          access_token: "expired-token",
        }), { status: 201 }),
        new Response("expired", { status: 401 }),
        new Response(JSON.stringify({
          workspace_id: "portal-workspace",
          session_id: "ses_current1",
          access_token: "current-token",
        }), { status: 201 }),
        new Response(JSON.stringify({ dataset_id: "dat_12345678" }), { status: 201 }),
        new Response(JSON.stringify({
          shape: { rows: 1, columns: 1 },
          fields: [],
          sample_rows: [],
          privacy_warnings: [],
          quality_findings: [],
        }), { status: 200 }),
        new Response(JSON.stringify({ proposals: [] }), { status: 200 }),
      ];
      const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
        async () => responses.shift() ?? new Response(null, { status: 500 }),
      );

      await new DataAgentClient("http://127.0.0.1:8000").upload(
        new File(["id\n1"], "data.csv", { type: "text/csv" }),
        "portal-workspace",
      );

      expect(fetchMock).toHaveBeenCalledTimes(6);
      expect(fetchMock.mock.calls[1]?.[1]?.headers).toEqual({
        "X-Session-Token": "expired-token",
      });
      expect(fetchMock.mock.calls[3]?.[1]?.headers).toEqual({
        "X-Session-Token": "current-token",
    });
  });
});
