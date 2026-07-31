# Sprint 03 — Five-workbook acceptance suite

## Goal

Prove that data-driven application generation works across different data
shapes and business scenarios.

## Workbooks

1. Workforce and revenue: time series, categories, two worksheets.
2. Retail operations: transactions, products, stores, dates, returns.
3. Project portfolio: milestones, status, budget, risk, sparse values.
4. Customer success: accounts, renewals, usage, satisfaction, privacy-like
   fields that must be redacted.
5. Inventory and supply chain: stock, lead time, supplier, reorder points,
   negative and zero edge cases.

## Acceptance

- Each workbook uploads within configured limits and exposes worksheet choice.
- Profiling, privacy warnings, chart selection, code generation, build, iframe
  rendering, conversational edit, and generated-file export succeed.
- Tests cover empty cells, duplicate headers, dates, currencies, percentages,
  formulas read as values, large numeric ranges, and unsupported content.

