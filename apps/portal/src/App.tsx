import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type {
  Application,
  PlatformPolicy,
  VisualizationTemplate,
  WriteOperation,
} from "@vibecode/contracts";

import {
  buildApplication,
  createInitialForm,
  evaluateApplicationPolicy,
  validateContract,
  type FormState,
  type PolicyEvaluation,
} from "./lib/application.js";
import {
  HttpPolicyClient,
  RequestAutomationClient,
  type AutomationResult,
} from "./lib/clients.js";
import { DataWorkspace } from "./DataWorkspace.js";
import type { GeneratedFile } from "@vibecode/ui-composer";

const policyClient = new HttpPolicyClient();
const automationClient = new RequestAutomationClient();

const steps = [
  "Identity & source",
  "Hosting",
  "Ingress",
  "Fabric data",
  "Lifecycle",
  "Design reference",
  "Visualizations",
  "Review & submit",
] as const;

const visualizations: Array<{ value: VisualizationTemplate; label: string }> = [
  { value: "kpiRevenue", label: "Revenue KPI" },
  { value: "kpiRetention", label: "Retention KPI" },
  { value: "kpiSatisfaction", label: "Satisfaction KPI" },
  { value: "lineTrend", label: "Line trend" },
  { value: "sortedBarSegments", label: "Sorted segment bars" },
  { value: "funnel", label: "Funnel" },
  { value: "heatmap", label: "Heatmap" },
  { value: "scatterplot", label: "Scatterplot" },
  { value: "chartAdjacentTable", label: "Chart-adjacent table" },
];

export function App() {
  const [experience, setExperience] = useState<"request" | "data">("data");
  const [form, setForm] = useState<FormState>(createInitialForm);
  const [step, setStep] = useState(0);
  const [policy, setPolicy] = useState<PlatformPolicy>();
  const [policyError, setPolicyError] = useState("");
  const [policyEvaluation, setPolicyEvaluation] = useState<PolicyEvaluation>();
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [result, setResult] = useState<AutomationResult>();
  const [submitting, setSubmitting] = useState(false);
  const [generatedFiles, setGeneratedFiles] = useState<readonly GeneratedFile[]>([]);
  const application = useMemo(() => buildApplication(form), [form]);

  useEffect(() => {
    policyClient.loadPolicy().then(setPolicy).catch((error: unknown) => {
      setPolicyError(error instanceof Error ? error.message : "Unable to load platform policy.");
    });
  }, []);

  useEffect(() => {
    if (policy) setPolicyEvaluation(evaluateApplicationPolicy(application, policy));
  }, [application, policy]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setResult(undefined);
  };

  const validate = async (): Promise<boolean> => {
    const contractErrors = validateContract(application);
    let evaluation = policyEvaluation;
    if (policy) {
      try {
        evaluation = await policyClient.validate(application, policy);
        setPolicyEvaluation(evaluation);
      } catch (error) {
        contractErrors.push(error instanceof Error ? error.message : "Policy validation failed.");
      }
    } else {
      contractErrors.push("Platform policy is not available.");
    }
    const errors = [...contractErrors, ...(evaluation?.errors ?? [])];
    setValidationErrors(errors);
    return errors.length === 0;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setResult(undefined);
    if (!form.writeConsent) {
      setValidationErrors(["Confirm that submission may create or update an issue and configuration pull request."]);
      return;
    }
    setSubmitting(true);
    try {
      if (!(await validate())) return;
      setResult(await automationClient.submit(application, generatedFiles));
    } catch (error) {
      setValidationErrors([error instanceof Error ? error.message : "Submission failed."]);
    } finally {
      setSubmitting(false);
    }
  };

  const move = (direction: number) => {
    setStep((current) => Math.max(0, Math.min(steps.length - 1, current + direction)));
    document.querySelector("main")?.focus();
  };

  if (experience === "data") {
    return <DataWorkspace onContinue={(files) => {
      setGeneratedFiles(files);
      setStep(1);
      setExperience("request");
    }} />;
  }

  return (
    <>
      <header className="hero">
        <div className="hero__content">
          <span className="eyebrow">Governed application delivery</span>
          <h1>Turn your app intent into a secure, reviewable request.</h1>
          <p>
            Choose outcomes, understand cost and security implications, then preview the exact
            Application contract before automation creates an issue and configuration PR.
          </p>
        </div>
        <div className="hero__actions">
          <button type="button" onClick={() => setExperience("data")}>Open data workspace</button>
          <div className="mode-badge" aria-label="Current automation mode">
            Request automation service
          </div>
        </div>
      </header>

      <div className="layout">
        <nav className="steps" aria-label="Request sections">
          <p className="steps__title">Your request</p>
          <ol>
            {steps.map((label, index) => (
              <li key={label}>
                <button
                  type="button"
                  className={index === step ? "active" : ""}
                  aria-label={label}
                  aria-current={index === step ? "step" : undefined}
                  onClick={() => setStep(index)}
                >
                  <span>{index + 1}</span>{label}
                </button>
              </li>
            ))}
          </ol>
          {policy && (
            <div className="policy-chip">
              <strong>{policy.metadata.name}</strong>
              <span>Policy v{policy.metadata.version}</span>
            </div>
          )}
        </nav>

        <main tabIndex={-1}>
          {policyError && <ErrorPanel title="Policy could not be loaded" errors={[policyError]} />}
          <form onSubmit={submit} noValidate>
            <section className="panel" aria-labelledby="step-title">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Step {step + 1} of {steps.length}</span>
                  <h2 id="step-title">{steps[step]}</h2>
                </div>
                <span className="progress-label">{Math.round(((step + 1) / steps.length) * 100)}%</span>
              </div>
              <div className="progress" aria-hidden="true">
                <span style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
              </div>

              {step === 0 && <IdentitySource form={form} set={set} />}
              {step === 1 && <Hosting form={form} set={set} policy={policy} />}
              {step === 2 && <Ingress form={form} set={set} />}
              {step === 3 && <FabricData form={form} set={set} policy={policy} />}
              {step === 4 && <Lifecycle form={form} set={set} policy={policy} />}
              {step === 5 && <DesignReference form={form} set={set} policy={policy} />}
              {step === 6 && <Visualizations form={form} set={set} />}
              {step === 7 && (
                <Review
                  application={application}
                  form={form}
                  set={set}
                  evaluation={policyEvaluation}
                />
              )}

              {validationErrors.length > 0 && (
                <ErrorPanel title="Review these items before submission" errors={validationErrors} />
              )}
              {result && <ResultPanel result={result} />}

              <div className="actions">
                <button type="button" className="secondary" onClick={() => move(-1)} disabled={step === 0}>
                  Back
                </button>
                {step < steps.length - 1 ? (
                  <button type="button" onClick={() => move(1)}>Continue</button>
                ) : (
                  <button type="submit" disabled={submitting}>
                    {submitting ? "Validating…" : "Submit request"}
                  </button>
                )}
              </div>
            </section>
          </form>
        </main>

        <aside className="guidance" aria-label="Live guidance">
          <h2>Recommendation</h2>
          <p>{policyEvaluation?.recommendations[0] ?? "Loading policy guidance…"}</p>
          <div className="metric">
            <span>Estimated cost band</span>
            <strong>{policyEvaluation?.costBand ?? "—"}</strong>
          </div>
          <h3>Security implications</h3>
          <ul>
            {(policyEvaluation?.securityImplications ?? []).map((item) => <li key={item}>{item}</li>)}
          </ul>
          <h3>Likely reviews</h3>
          {policyEvaluation?.requiredApprovals.length ? (
            <ul>{policyEvaluation.requiredApprovals.map((item) => <li key={item}>{item}</li>)}</ul>
          ) : <p>No additional conditional review identified.</p>}
        </aside>
      </div>
      <footer>VibeCode portal · Configuration is reviewed before deployment · No credentials belong in this form</footer>
    </>
  );
}

type Setter = <K extends keyof FormState>(key: K, value: FormState[K]) => void;
interface SectionProps { form: FormState; set: Setter; policy?: PlatformPolicy | undefined }

function IdentitySource({ form, set }: SectionProps) {
  return (
    <div className="fields">
      <Callout title="Start with accountable ownership">
        We use this identity and source information for the generated manifest, review routing,
        cost ownership, and lifecycle notifications.
      </Callout>
      <Field label="Application name" hint="Lowercase DNS label, for example inventory-viewer" required>
        <input value={form.name} onChange={(e) => set("name", e.target.value.toLowerCase())} required pattern="[a-z0-9-]+" />
      </Field>
      <Field label="Display name" required><input value={form.displayName} onChange={(e) => set("displayName", e.target.value)} required /></Field>
      <Field label="Business purpose" wide><textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={3} /></Field>
      <Field label="Owning team" required><input value={form.ownerTeam} onChange={(e) => set("ownerTeam", e.target.value)} required /></Field>
      <Field label="Owner contact" required><input type="email" value={form.ownerContact} onChange={(e) => set("ownerContact", e.target.value)} required /></Field>
      <Field label="Cost center" required><input value={form.costCenter} onChange={(e) => set("costCenter", e.target.value)} required /></Field>
      <Field label="Data classification" required>
        <select value={form.dataClassification} onChange={(e) => set("dataClassification", e.target.value as FormState["dataClassification"])}>
          <option value="public">Public</option><option value="internal">Internal</option>
          <option value="confidential">Confidential</option><option value="restricted">Restricted</option>
        </select>
      </Field>
      <Field label="GitHub repository URL" required wide><input type="url" value={form.repository} onChange={(e) => set("repository", e.target.value)} placeholder="https://github.com/organization/repository" required /></Field>
      <Field label="Git ref" hint="Branch, tag, or commit" required><input value={form.ref} onChange={(e) => set("ref", e.target.value)} required /></Field>
      <Field label="Source path" hint="Optional monorepo-relative path"><input value={form.sourcePath} onChange={(e) => set("sourcePath", e.target.value)} /></Field>
      <Choice
        legend="Build strategy"
        value={form.buildStrategy}
        onChange={(value) => set("buildStrategy", value as FormState["buildStrategy"])}
        choices={[
          { value: "source", label: "Build from source", description: "Use a supported managed runtime." },
          { value: "dockerfile", label: "Use Dockerfile", description: "Use an existing reviewed container definition." },
        ]}
      />
      {form.buildStrategy === "source" ? (
        <Field label="Runtime" required>
          <select value={form.runtime} onChange={(e) => set("runtime", e.target.value as FormState["runtime"])}>
            <option value="node">Node.js</option><option value="dotnet">.NET</option><option value="python">Python</option>
            <option value="java">Java</option><option value="static">Static site</option>
          </select>
        </Field>
      ) : <Field label="Dockerfile path" required><input value={form.dockerfile} onChange={(e) => set("dockerfile", e.target.value)} required /></Field>}
    </div>
  );
}

function Hosting({ form, set, policy }: SectionProps) {
  const allowed = policy?.spec.allowedHostingPlatforms ?? ["appService", "containerApps"];
  const allowedFabricModes = policy?.spec.dataAgentWorkspace.allowedFabricApplicationModes ?? [
    "fabricIqDataAgent",
    "fabricEmbed",
    "extensibilityToolkit",
  ];
  return (
    <div className="fields">
      <Choice
        legend="Where should the data experience be available?"
        value={form.fabricApplicationMode}
        onChange={(value) => set("fabricApplicationMode", value as FormState["fabricApplicationMode"])}
        choices={[
          { value: "none", label: "Secure Azure web app", description: "Deploy the React and FastAPI application privately using the selected Azure host." },
          { value: "fabricIqDataAgent", label: "Fabric IQ + Data Agent", description: "Connect to a published Fabric Data Agent with delegated user access.", disabled: !allowedFabricModes.includes("fabricIqDataAgent") },
          { value: "fabricEmbed", label: "Fabric Embed", description: "Embed a supported Real-Time Dashboard using delegated permissions and F capacity.", disabled: !allowedFabricModes.includes("fabricEmbed") },
          { value: "extensibilityToolkit", label: "Fabric app", description: "Publish the experience inside Fabric using the Extensibility Toolkit.", disabled: !allowedFabricModes.includes("extensibilityToolkit") },
        ]}
      />
      {form.fabricApplicationMode !== "none" && (
        <Callout title="Fabric application deployment" tone="warning">
          Preview, tenant, publication, capacity, and delegated-permission prerequisites are
          validated before deployment. The React and FastAPI runtime remains hosted in the
          governed private Azure environment.
        </Callout>
      )}
      {(form.fabricApplicationMode === "fabricIqDataAgent" || form.fabricApplicationMode === "fabricEmbed") && (
        <Field label="Fabric workspace ID" required>
          <input value={form.fabricAppWorkspaceId} onChange={(event) => set("fabricAppWorkspaceId", event.target.value)} required />
        </Field>
      )}
      {form.fabricApplicationMode === "fabricIqDataAgent" && (
        <>
          <Field label="Published Fabric Data Agent ID" required>
            <input value={form.fabricDataAgentId} onChange={(event) => set("fabricDataAgentId", event.target.value)} required />
          </Field>
          <Field label="Fabric network mode" required>
            <select value={form.fabricNetworkMode} onChange={(event) => set("fabricNetworkMode", event.target.value as FormState["fabricNetworkMode"])}>
              <option value="workspacePrivateLink">Workspace Private Link</option>
              <option value="tenantPrivateLink">Tenant Private Link</option>
              <option value="public">Public endpoint</option>
            </select>
          </Field>
        </>
      )}
      {form.fabricApplicationMode === "fabricEmbed" && (
        <Field label="Real-Time Dashboard item ID" required>
          <input value={form.fabricItemId} onChange={(event) => set("fabricItemId", event.target.value)} required />
        </Field>
      )}
      {form.fabricApplicationMode === "extensibilityToolkit" && (
        <Field label="Fabric workload manifest package" required wide>
          <input value={form.fabricManifestPackage} onChange={(event) => set("fabricManifestPackage", event.target.value)} required />
        </Field>
      )}
      <Callout title="Recommended: App Service for conventional apps">
        Choose Container Apps when you need an existing container, revisions, event-driven scale,
        or multiple containers. Both choices keep the application origin private.
      </Callout>
      <Choice
        legend="Secure runtime host"
        value={form.hostingPlatform}
        onChange={(value) => set("hostingPlatform", value as FormState["hostingPlatform"])}
        choices={[
          { value: "appService", label: "Azure App Service", description: "Simpler operations for supported web runtimes.", disabled: !allowed.includes("appService") },
          { value: "containerApps", label: "Azure Container Apps", description: "Container-native scaling and revision traffic.", disabled: !allowed.includes("containerApps") },
        ]}
      />
      <Callout title="Identity and deployment boundary" tone="security">
        Generated infrastructure uses managed identity and GitHub Actions OIDC where supported.
        Submission creates review artifacts—it does not directly deploy or accept executable infrastructure.
      </Callout>
    </div>
  );
}

function Ingress({ form, set }: SectionProps) {
  return (
    <div className="fields">
      <Choice
        legend="Who needs access?"
        value={form.ingressMode}
        onChange={(value) => set("ingressMode", value as FormState["ingressMode"])}
        choices={[
          { value: "privateOnly", label: "Approved private users only", description: "No public origin; private endpoint and DNS are required." },
          { value: "controlledPublic", label: "Internet users", description: "Front Door Premium, WAF, HTTPS, domain controls, and security review." },
        ]}
      />
      {form.ingressMode === "controlledPublic" && (
        <>
          <Callout title="Public does not mean direct origin exposure" tone="warning">
            Controlled public access adds edge and WAF cost. The application origin remains private,
            and an approved security reference is required.
          </Callout>
          <Field label="Approved domain" required><input value={form.domain} onChange={(e) => set("domain", e.target.value)} placeholder="app.example.com" required /></Field>
          <Approval prefix="security" title="Security approval" form={form} set={set} />
        </>
      )}
    </div>
  );
}

function FabricData({ form, set, policy }: SectionProps) {
  const toggleOperation = (operation: WriteOperation) =>
    set("allowedOperations", form.allowedOperations.includes(operation)
      ? form.allowedOperations.filter((item) => item !== operation)
      : [...form.allowedOperations, operation]);
  return (
    <div className="fields">
      <Choice
        legend="How will the app use Fabric data?"
        value={form.dataMode}
        onChange={(value) => set("dataMode", value as FormState["dataMode"])}
        choices={[
          { value: "none", label: "No organizational data", description: "Least privilege and lowest integration overhead." },
          { value: "readOnly", label: "Display or analyze existing data", description: "SELECT-only access; cannot change the system of record." },
          { value: "writeBack", label: "Create or change business records", description: "Requires constrained operations, controls, and data-owner approval." },
        ]}
      />
      {form.dataMode !== "none" && (
        <>
          <Callout title={form.dataMode === "readOnly" ? "Read-only is recommended for analytics" : "Writeback carries material data risk"} tone={form.dataMode === "writeBack" ? "warning" : "info"}>
            {form.dataMode === "readOnly"
              ? "The generated identity receives access only to the named approved objects."
              : "Document retries, audit, and recovery. Delete and execute scopes should be exceptional."}
          </Callout>
          <Field label="Fabric workspace" hint={`Allowed: ${policy?.spec.fabric.allowedWorkspaceIds.join(", ") ?? "policy loading"}`} required>
            <input value={form.workspaceId} onChange={(e) => set("workspaceId", e.target.value)} required />
          </Field>
          <Field label="Fabric database" hint={`Allowed: ${policy?.spec.fabric.allowedDatabaseIds.join(", ") ?? "policy loading"}`} required>
            <input value={form.databaseId} onChange={(e) => set("databaseId", e.target.value)} required />
          </Field>
          <Field label="Approved objects" hint="One schema.Object per line or comma separated" required wide>
            <textarea value={form.approvedObjects} onChange={(e) => set("approvedObjects", e.target.value)} rows={3} required />
          </Field>
        </>
      )}
      {form.dataMode === "writeBack" && (
        <>
          <Field label="Business justification" required wide><textarea minLength={20} value={form.businessJustification} onChange={(e) => set("businessJustification", e.target.value)} rows={3} required /></Field>
          <fieldset className="check-group wide">
            <legend>Allowed write operations</legend>
            {(["insert", "update", "delete", "execute"] as WriteOperation[]).map((operation) => (
              <label key={operation}><input type="checkbox" checked={form.allowedOperations.includes(operation)} onChange={() => toggleOperation(operation)} />{operation}</label>
            ))}
          </fieldset>
          <Field label="Idempotency and retry plan" required wide><textarea minLength={20} value={form.idempotencyPlan} onChange={(e) => set("idempotencyPlan", e.target.value)} rows={3} required /></Field>
          <Field label="Audit plan" required wide><textarea minLength={20} value={form.auditPlan} onChange={(e) => set("auditPlan", e.target.value)} rows={3} required /></Field>
          <Field label="Recovery plan" required wide><textarea minLength={20} value={form.recoveryPlan} onChange={(e) => set("recoveryPlan", e.target.value)} rows={3} required /></Field>
          <Approval prefix="data" title="Data-owner approval" form={form} set={set} />
        </>
      )}
    </div>
  );
}

function Lifecycle({ form, set, policy }: SectionProps) {
  return (
    <div className="fields">
      <Callout title="Bound cost and ownership over time">
        Nonproduction requests should expire or be reviewed regularly. Resource profiles constrain
        SKU, scale, and cost rather than exposing unrestricted Azure sizing.
      </Callout>
      <Field label="Environment" required>
        <select value={form.environment} onChange={(e) => set("environment", e.target.value as FormState["environment"])}>
          {(policy?.spec.allowedEnvironments ?? ["development", "test", "production"]).map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </Field>
      <Field label="Azure region" required>
        <select value={form.region} onChange={(e) => set("region", e.target.value)}>
          {(policy?.spec.allowedRegions ?? ["eastus2"]).map((value) => <option key={value}>{value}</option>)}
        </select>
      </Field>
      <Field label="Resource profile" required>
        <select value={form.resourceProfile} onChange={(e) => set("resourceProfile", e.target.value)}>
          {(policy?.spec.resourceProfiles ?? []).map((profile) => <option key={profile.name} value={profile.name}>{profile.name} · {profile.costBand} cost</option>)}
        </select>
      </Field>
      <Field label="Service objective" required>
        <select value={form.sloProfile} onChange={(e) => set("sloProfile", e.target.value as FormState["sloProfile"])}>
          {(policy?.spec.allowedSloProfiles ?? ["Sandbox", "Standard"]).map((value) => <option key={value}>{value}</option>)}
        </select>
      </Field>
      <Field label="Egress profile" required>
        <select value={form.egressProfile} onChange={(e) => set("egressProfile", e.target.value)}>
          {(policy?.spec.allowedEgressProfiles ?? ["restricted-web"]).map((value) => <option key={value}>{value}</option>)}
        </select>
      </Field>
      <Field label="Lifecycle stage" required>
        <select value={form.lifecycleStage} onChange={(e) => set("lifecycleStage", e.target.value as FormState["lifecycleStage"])}>
          <option value="preview">Preview</option><option value="active">Active</option><option value="retiring">Retiring</option>
        </select>
      </Field>
      <Field label="Review by" required><input type="date" value={form.reviewBy} onChange={(e) => set("reviewBy", e.target.value)} required /></Field>
      {form.lifecycleStage !== "active" && <Field label="Expires at" required><input type="datetime-local" value={toLocalDate(form.expiresAt)} onChange={(e) => set("expiresAt", toIsoDate(e.target.value))} required /></Field>}
      {form.environment === "production" && <Approval prefix="production" title="Production approval" form={form} set={set} />}
    </div>
  );
}

function DesignReference({ form, set, policy }: SectionProps) {
  return (
    <div className="fields">
      <label className="switch-row wide">
        <input type="checkbox" checked={form.useDesignReference} onChange={(e) => set("useDesignReference", e.target.checked)} />
        <span><strong>Use an authorized website as a design reference</strong><small>Optional. Produces normalized design guidance, not a copied page.</small></span>
      </label>
      {!form.useDesignReference ? (
        <Callout title="No external reference selected">
          The generated app will use platform-owned accessible design tokens and components.
        </Callout>
      ) : (
        <>
          <Callout title="Authorization is mandatory" tone="warning">
            Only unauthenticated public HTTPS pages may be analyzed. We do not request passwords,
            cookies, bypass paywalls, access private networks, or copy source pages and protected assets.
            Collection honors robots.txt and requires human review.
          </Callout>
          <Field label="Authorized HTTPS source" required wide><input type="url" value={form.designSourceUrl} onChange={(e) => set("designSourceUrl", e.target.value)} placeholder="https://www.example.com/" required /></Field>
          <Field label="Authorization basis" required>
            <select value={form.authorizationBasis} onChange={(e) => set("authorizationBasis", e.target.value as FormState["authorizationBasis"])}>
              <option value="customerOwned">Customer-owned website</option><option value="writtenPermission">Written permission</option>
            </select>
          </Field>
          <Field label="Confirmed by" required><input type="email" value={form.authorizationConfirmedBy} onChange={(e) => set("authorizationConfirmedBy", e.target.value)} required /></Field>
          <Field label="Confirmed at" required><input type="datetime-local" value={toLocalDate(form.authorizationConfirmedAt)} onChange={(e) => set("authorizationConfirmedAt", toIsoDate(e.target.value))} required /></Field>
          <Field label="Evidence reference" hint="Required when using written permission"><input value={form.evidenceReference} onChange={(e) => set("evidenceReference", e.target.value)} /></Field>
          <Field label="Allowed public paths" hint="One /path per line" required wide><textarea value={form.crawlPaths} onChange={(e) => set("crawlPaths", e.target.value)} rows={3} required /></Field>
          <Field label="Maximum pages" hint={`Policy limit: ${policy?.spec.designIntelligence.maxPagesPerRequest ?? 25}`} required>
            <input type="number" min={1} max={policy?.spec.designIntelligence.maxPagesPerRequest ?? 25} value={form.maxPages} onChange={(e) => set("maxPages", Number(e.target.value))} required />
          </Field>
          <Field label="Customer confirmation statement" required wide><textarea minLength={20} value={form.customerStatement} onChange={(e) => set("customerStatement", e.target.value)} rows={4} required /></Field>
          <label className="consent wide">
            <input type="checkbox" checked={form.authorizationAcknowledged} onChange={(e) => set("authorizationAcknowledged", e.target.checked)} />
            <span>I confirm the customer owns this site or provided written permission, the listed pages are public and authorized for analysis, and the output must derive design cues without copying HTML, CSS, text, imagery, logos, fonts, or trade dress.</span>
          </label>
        </>
      )}
    </div>
  );
}

function Visualizations({ form, set }: SectionProps) {
  const toggle = (value: VisualizationTemplate) =>
    set("visualizationTemplates", form.visualizationTemplates.includes(value)
      ? form.visualizationTemplates.filter((item) => item !== value)
      : [...form.visualizationTemplates, value]);
  return (
    <div className="fields">
      <Callout title="Accessible data first">
        Selected React templates use reusable Apache ECharts components with structured options,
        responsive layouts, meaningful ARIA labels, tooltips, filtering/zoom, theme integration,
        performance controls, and an equivalent accessible data table.
      </Callout>
      <fieldset className="template-grid wide">
        <legend>Visualization templates (optional)</legend>
        {visualizations.map(({ value, label }) => (
          <label key={value} className={form.visualizationTemplates.includes(value) ? "selected" : ""}>
            <input type="checkbox" checked={form.visualizationTemplates.includes(value)} onChange={() => toggle(value)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <p className="fine-print wide">Templates define governed presentation behavior only. Metric definitions, units, null handling, and accessible summaries remain part of application implementation and review.</p>
    </div>
  );
}

function Review({ application, form, set, evaluation }: { application: Application; form: FormState; set: Setter; evaluation?: PolicyEvaluation | undefined }) {
  return (
    <div className="review-stack">
      <Callout title="Nothing deploys on submit">
        Request automation validates this versioned payload, then creates or updates a structured
        issue and configuration PR. Reviewers and protected environments remain in control.
      </Callout>
      <div className="summary-grid">
        <Summary label="Hosting" value={application.hosting.platform} />
        <Summary label="Ingress" value={application.ingress.mode} />
        <Summary label="Fabric" value={application.data.mode} />
        <Summary label="Cost band" value={evaluation?.costBand ?? "unknown"} />
        <Summary label="Environment" value={application.environment} />
        <Summary label="Lifecycle" value={application.lifecycle.stage} />
      </div>
      <details open>
        <summary>Application JSON preview</summary>
        <pre aria-label="Application JSON preview">{JSON.stringify(application, null, 2)}</pre>
      </details>
      <label className="consent">
        <input type="checkbox" checked={form.writeConsent} onChange={(e) => set("writeConsent", e.target.checked)} />
        <span>I authorize request automation to create or update a GitHub issue, branch, and configuration pull request for this request. I understand deployment still requires policy validation and applicable human approvals.</span>
      </label>
    </div>
  );
}

function Approval({ prefix, title, form, set }: { prefix: "security" | "data" | "production"; title: string; form: FormState; set: Setter }) {
  const keys = prefix === "security"
    ? ["securityApprovalId", "securityApprovedBy", "securityApprovedAt"] as const
    : prefix === "data"
      ? ["dataApprovalId", "dataApprovedBy", "dataApprovedAt"] as const
      : ["productionApprovalId", "productionApprovedBy", "productionApprovedAt"] as const;
  return (
    <fieldset className="approval wide">
      <legend>{title}</legend>
      <Field label="Approval ID" hint="For example SEC-123" required><input value={form[keys[0]]} onChange={(e) => set(keys[0], e.target.value.toUpperCase())} required /></Field>
      <Field label="Approved by" required><input type="email" value={form[keys[1]]} onChange={(e) => set(keys[1], e.target.value)} required /></Field>
      <Field label="Approved at" required><input type="datetime-local" value={toLocalDate(form[keys[2]])} onChange={(e) => set(keys[2], toIsoDate(e.target.value))} required /></Field>
    </fieldset>
  );
}

function Field({ label, hint, required, wide, children }: { label: string; hint?: string; required?: boolean; wide?: boolean; children: ReactNode }) {
  return <label className={`field${wide ? " wide" : ""}`}><span>{label}{required && <b aria-hidden="true"> *</b>}</span>{children}{hint && <small>{hint}</small>}</label>;
}

function Choice({ legend, value, choices, onChange }: { legend: string; value: string; choices: Array<{ value: string; label: string; description: string; disabled?: boolean }>; onChange: (value: string) => void }) {
  return (
    <fieldset className="choice-group wide">
      <legend>{legend}</legend>
      {choices.map((choice) => (
        <label key={choice.value} className={value === choice.value ? "selected" : ""}>
          <input type="radio" name={legend} value={choice.value} checked={value === choice.value} disabled={choice.disabled} onChange={() => onChange(choice.value)} />
          <span><strong>{choice.label}</strong><small>{choice.description}</small></span>
        </label>
      ))}
    </fieldset>
  );
}

function Callout({ title, tone = "info", children }: { title: string; tone?: "info" | "warning" | "security"; children: ReactNode }) {
  return <div className={`callout callout--${tone} wide`}><strong>{title}</strong><p>{children}</p></div>;
}

function ErrorPanel({ title, errors }: { title: string; errors: string[] }) {
  return <div className="error-panel" role="alert"><strong>{title}</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div>;
}

function ResultPanel({ result }: { result: AutomationResult }) {
  const configurationUrl =
    result.mode === "mock"
      ? result.issueUrl.replace(/\/issue$/u, "/application")
      : `https://github.com/${result.repository}/blob/${result.branch
          .split("/")
          .map(encodeURIComponent)
          .join("/")}/${result.configurationPath}`;
  return (
    <div className="result-panel" role="status">
      <span className="eyebrow">{result.mode} result · {result.requestId}</span>
      <h3>Request artifacts generated</h3>
      <p>Repository {result.repository} · correlation {result.correlationId}</p>
      <div className="result-grid">
        <div><strong>Issue</strong><p><a href={result.issueUrl} target="_blank" rel="noreferrer">Open generated issue</a></p></div>
        <div><strong>Pull request</strong><p><a href={result.pullRequestUrl} target="_blank" rel="noreferrer">Open generated pull request</a></p></div>
        <div><strong>Application artifact</strong><p><a href={configurationUrl} target="_blank" rel="noreferrer">{result.configurationPath}</a></p></div>
        <div><strong>Branch</strong><p><code>{result.branch}</code></p></div>
      </div>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}

function toLocalDate(value: string): string {
  return value ? value.replace(/Z$/u, "").slice(0, 16) : "";
}

function toIsoDate(value: string): string {
  return value ? new Date(value).toISOString() : "";
}
