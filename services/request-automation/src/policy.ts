import type { PolicyValidationResult } from "@vibecode/policy";

interface PolicyApi {
  validatePolicy(
    applicationInput: unknown,
    policyInput: unknown,
  ): PolicyValidationResult;
}

async function loadPolicyApi(): Promise<PolicyApi> {
  try {
    return (await import("@vibecode/policy")) as PolicyApi;
  } catch (error) {
    if (
      error === null ||
      typeof error !== "object" ||
      !("code" in error) ||
      (error as { code?: unknown }).code !== "ERR_MODULE_NOT_FOUND"
    ) {
      throw error;
    }
    // Supports an uninstalled local workspace after its referenced project is built.
    return (await import("../../../packages/policy/dist/index.js")) as PolicyApi;
  }
}

const policyApi = await loadPolicyApi();

export const validatePolicy = policyApi.validatePolicy;
