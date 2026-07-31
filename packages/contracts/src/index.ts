import {
  Ajv2020,
  type ErrorObject,
  type ValidateFunction,
} from "ajv/dist/2020.js";

import applicationSchema from "../../../schemas/application.schema.json" with {
  type: "json",
};
import platformPolicySchema from "../../../schemas/platform-policy.schema.json" with {
  type: "json",
};

import type { Application, PlatformPolicy } from "./types.js";

export * from "./types.js";

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictRequired: false,
  strictTypes: false,
});
ajv.addFormat("date", /^\d{4}-\d{2}-\d{2}$/u);
ajv.addFormat(
  "date-time",
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u,
);
ajv.addFormat("email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/u);
ajv.addFormat(
  "hostname",
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu,
);
ajv.addFormat("uri", (value: string) => URL.canParse(value));
ajv.addFormat(
  "uuid",
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
);

export const validateApplication: ValidateFunction<Application> =
  ajv.compile<Application>(applicationSchema);

export const validatePlatformPolicy: ValidateFunction<PlatformPolicy> =
  ajv.compile<PlatformPolicy>(platformPolicySchema);

export function formatValidationErrors(
  errors: ErrorObject[] | null | undefined,
): string[] {
  return (errors ?? []).map(
    ({ instancePath, message }) =>
      `${instancePath || "/"} ${message ?? "is invalid"}`,
  );
}
