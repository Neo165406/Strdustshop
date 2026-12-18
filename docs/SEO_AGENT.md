# StrDustShop Autonomous SEO Agent — Phase 1

## What it does

The Phase 1 agent performs a read-only technical crawl of the live storefront. It is deliberately limited to public pages and does not write to Firebase, Firestore, the product catalogue, orders, prices, inventory, or production code.

It checks:

- `robots.txt` and the XML sitemap.
- HTTP status and content type for sitemap URLs.
- Missing or duplicate title tags and meta descriptions.
- Missing/multiple H1 elements.
- Missing or mismatched canonical URLs.
- `noindex` pages that are still listed in the sitemap.
- Images with missing or empty `alt` attributes.
- A bounded sample of internal links for 404/410 and server errors.

## Schedule

- Automatic: daily at 07:17 Bangladesh time (01:17 UTC).
- Manual: GitHub → Actions → “StrDustShop SEO Agent — Deep Audit” → Run workflow.
- Pull requests changing the audit code or workflow run the audit as a validation check.

## Reports

Each run uploads two files as a GitHub Actions artifact for 30 days:

- `SEO-AUDIT-REPORT.md`: human-readable findings and page checks.
- `seo-audit.json`: machine-readable crawl facts for future trend analysis.

## Phase 1 boundaries

The agent reports issues; it does not automatically edit pages or deploy fixes. Search rankings, Google indexing, backlinks, conversions, and Core Web Vitals require connected data sources such as Search Console or analytics and are not inferred from a public crawl.

Product prices are never read for mutation or changed. All catalogue and checkout data remain untouched.

## Next phases

1. Connect Google Search Console read-only for query, page, indexing, and sitemap performance data.
2. Add trend comparisons between audit artifacts.
3. Generate proposed code fixes on a feature branch and open a pull request.
4. Require human approval before any production merge or deployment.
