# `@vibecode/policy`

Strictly validates `Application` and `PlatformPolicy` documents, then applies
cross-document platform constraints.

```ts
import { validatePolicy } from "@vibecode/policy";

const result = validatePolicy(application, platformPolicy);
```

`result.errors` contains normalized `{ code, document, path, message }` objects
and never includes rejected document values.

After building, the CLI accepts application and policy JSON paths:

```text
vibecode-policy application.json platform-policy.json
```

It exits `0` for a valid request, `1` for validation failures, and `2` for
usage, file, or JSON input errors.
