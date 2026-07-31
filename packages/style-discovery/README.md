# `@vibecode/style-discovery`

Authorized, bounded discovery of design tokens and component cues from a public
HTTPS website. The output contains normalized observations and provenance only:
it never includes page markup, images, fonts, or other site assets.

```sh
vibecode-style-discovery \
  --url https://customer.example/ \
  --authorized \
  --customer-confirmation "Ticket CUST-1234" \
  --allow-path / --allow-path /products/ \
  --max-pages 10 \
  --output style-report.json
```

Authorization and a non-empty customer confirmation are mandatory. Results are
always emitted with `reviewStatus: "human_review_required"`.

Library consumers call `discoverWebsiteStyle(request, dependencies)`. Inject
`fetcher` and `dnsResolver` to apply platform networking controls or deterministic
tests. Nonstandard ports are denied by default and may only be enabled with an
explicit policy containing the exact allowed port.
