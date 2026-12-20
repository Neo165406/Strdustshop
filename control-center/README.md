# StardustShop AI Control Center

Separate React/Vite control plane for the existing HTML/CSS/JavaScript storefront.

## Current status

This is the UI foundation only. It deliberately displays no fabricated store metrics and does not yet read or write Firestore. Existing storefront files and prices are not changed.

## Local development

```bash
cd control-center
npm install
npm run dev
```

Build:

```bash
npm run build
```

## Planned integration sequence

1. Firebase Authentication and server-verified admin authorization.
2. Read-only product, inventory and order summaries from the existing Firestore collections.
3. Allowlisted product and stock updates with audit logging.
4. AI assistant with approval-required actions.
5. SEO, analytics and social publishing integrations.

## Security rules

- Never put Firebase Admin credentials, AI provider keys, Meta tokens or MCP access tokens in Vite variables or browser bundles.
- Browser access must use Firebase Authentication.
- Every privileged backend route must verify the Firebase ID token and an explicit admin UID/role.
- Destructive or externally visible operations must require explicit confirmation and produce an audit record.
- Keep existing storefront and checkout behavior independent from this control plane.
