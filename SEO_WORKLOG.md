# StrDust SEO Work Log

## 2026-11-30 — Autonomous SEO maintenance

### Repository and baseline
- Repository: https://github.com/Neo165406/Strdustshop (default branch `main`).
- Live domain: https://strdustshop.vercel.app/
- Search Console account/property checked through Windsor.ai: `https://strdustshop.vercel.app/`.
- Latest available aggregate Search Console snapshot from this run: last 28 days — 0 clicks, 16 impressions, 0% CTR, average position 16.88. This is a low-volume baseline; it does not establish that individual pages have no clicks.
- Latest recent site commits already include category inventory diagnostics and mobile/hero UI work. No SEO category or product URL was added in this change.

### Verified code finding
- `api/product.js` server-renders Product JSON-LD and previously assigned the generic store-level `/og-image.jpg` to the Product `image` property when a product had no catalogue photo.
- The same fallback is appropriate for social preview metadata, but it is not a real image of the individual product. Product structured data should omit `image` when no actual product image exists.
- Product canonical URL, title, description, offer, price, availability and lookup logic are otherwise unchanged.

### Change on feature branch
- Branch: `seo/omit-generic-product-schema-image-2026-11-30`.
- File: `api/product.js`.
- Product JSON-LD now includes only valid absolute HTTP(S) catalogue image URLs; if none exist, the `image` property is omitted during JSON serialization.
- The generic `/og-image.jpg` fallback remains for Open Graph/Twitter preview tags.
- No product records, prices, stock, categories, customer/order data, checkout, payment, credentials, Firebase rules or business policies were changed.

### Validation and deployment
- Source review caught and corrected an over-escaped URL-validation regex before merge. Follow-up assertions confirm the regex is the valid HTTP(S) pattern, the social fallback remains, Product schema references only the filtered catalogue image list, and product URL generation is unchanged.
- No JavaScript runtime/build test has been run; no project test script is declared in the root `package.json` (it only declares `firebase-admin`); no build/test command is claimed.
- Live HTTP and rendered JSON-LD checks have not yet been run from this environment.
- PR and deployment status to be recorded after CI and merge checks.

### Next priority
1. Verify representative live category and product URLs against actual Firestore catalog availability.
2. Confirm live sitemap URL list and canonical consistency.
3. Expand buyer-intent metadata only where the actual catalog supports the category/product.
