# StrDust SEO Work Log

## 4 December 2026 — Search functionality and Product image structured data

### Verified findings
- The homepage search form submits a `q` parameter to `shop.html`, but the shop page previously ignored that parameter and did not expose a search field.
- The shared product fetch helper retrieves catalogue documents before applying the display limit, so filtering by verified fields (product name, description and category labels) can be applied before the limit without changing Firestore data or the category query.
- The server-rendered Product JSON-LD used the generic Open Graph image as a fallback Product image when a catalogue item had no actual product image. The generic image remains suitable for social previews, but is not a product-specific image.

### Changes on feature branch
- `products.js`: optional query filter against product name, description, category ID and known Bengali/English category labels.
- `shop.html`: visible search form; reads and preserves `q`; keeps category/sort state; supports browser back/forward navigation.
- `api/product.js`: only includes `Product.image` when the product has actual catalogue images. Open Graph/Twitter fallback behavior remains unchanged.

### Pull request and verification
- PR: https://github.com/Neo165406/Strdustshop/pull/18
- Branch: `seo/search-functionality-and-product-schema-image-2026-12-04`
- Application-change commit: `bc7efcd8cea67ba1bdc1a6d8c92cab5e8d3f4fc2` (Vercel success).
- Documentation commit: `deecbeb59a55beccceb0d8072eac78c4f61275cd` (Vercel status pending at last check).
- GitHub Actions workflow runs: none returned.
- Review submissions: none at time of check.
- Inline review threads: none at time of check.
- Live HTTP/browser verification: unavailable; the execution environment could not resolve the site's DNS.
- Production merge: PR #18 merged by squash as commit `16cffd572dd0783ff5483a41484d87258498b08b`. The merge operation succeeded through GitHub's normal merge endpoint; no protection or review safeguards were bypassed.

### Outstanding items
- PR #16 and PR #17 were closed as superseded after their safe changes were consolidated into merged PR #18.
- Gender-based menu filters remain unimplemented because the actual product gender field and semantics have not been verified. The malformed perfume submenu destinations therefore remain unchanged rather than sending visitors to misleading filtered results.
- Recheck the live search experience and structured data when production DNS/browser access is available.


## 4 December 2026 — Consolidated remaining SEO fixes

- Consolidated the safe metadata, indexability and product-image fixes previously tracked in PRs #16 and #17 into PR #18 so search functionality and metadata remain consistent in one review.
- `api/product.js`: missing product IDs now return 404 with `X-Robots-Tag: noindex, follow`; Product JSON-LD includes only absolute HTTP(S) catalogue image URLs. The generic Open Graph image remains only as a social-preview fallback.
- `index.html`: removed the unverified 1–3 day Dhaka delivery promise from OnlineStore structured data. The SearchAction declaration remains because the shop page now implements the `q` search parameter.
- `shop.html`: removed unsupported originality/delivery claims and unrelated footwear/fragrance keywords from the generic shop metadata while retaining the search form and query filtering.
- `track-order.html`: changed robots to `noindex, follow`; the customer utility and URL remain available.
- PRs #16 and #17 are duplicate/overlapping source branches; keep them open only until the consolidated PR #18 is verified and accepted. Do not merge overlapping PRs independently.
- Merged commit `16cffd572dd0783ff5483a41484d87258498b08b` has a Vercel deployment status of pending at the latest check. Live DNS/browser checks are still unavailable from this environment.


## Merge record — 4 December 2026
- Consolidated PR #18 merged to `main` as `16cffd572dd0783ff5483a41484d87258498b08b`.
- Overlapping PRs #16 and #17 closed as superseded; no separate duplicate merge was performed.
- Vercel status for the merge commit: pending at last check. Do not describe the changes as live until deployment status succeeds.
- Live production HTTP checks remain unavailable due DNS resolution failures in this execution environment.


## 4 December 2026 — Mobile category navigation

- Verified the mobile menu used unsupported `tag=men`, `tag=women` and `tag=sale` query parameters. No gender/audience field or tag-filter implementation exists in the repository.
- Replaced the inert submenu controls with direct links to the configured category routes: `/category/tshirt`, `/category/pant`, `/category/watch`, `/category/perfume`, `/category/jewelry`, and `/category/footwear`.
- Removed unsupported gender-specific perfume links and the unsupported SALE filter rather than pretending those filters work.
- Static assertions passed for all route keys, the Vercel category rewrite, absence of unsupported tag parameters and compatibility with the shared mobile-menu click/close behavior.
- PR #19 merged by squash as `7bf058034e32765d01b4deaadd369aff227617e4`.
- Vercel preview for PR #19 was successful before merge. The deployment status for the merge commit is pending at the latest check; verify before describing this navigation fix as live.


## 21 December 2026 — Deep technical SEO audit and remediation

### Verified live audit (GitHub Actions run #8)
- Production audit completed successfully against 15 sitemap URLs and 41 internal links.
- No critical issues. Findings: 8 high, 7 medium, 22 low.
- Five reported broken links were false positives caused by the audit crawler ignoring the existing `<base href="/">` on server-rendered category pages. The remaining three were links to empty `gadget`, `jewelry`, and `trimmer` categories that correctly return 404 while they have no products.
- All seven product pages returned HTTP 200 with unique canonical URLs and product metadata, but product headings were client-rendered only; static HTML had no H1.
- Category titles duplicated English and Bengali variants, producing 73–78 character titles. Three long perfume product titles exceeded the review threshold.
- Image-alt warnings were decorative brand-emblem images marked `aria-hidden="true"`, not meaningful product images.

### Remediation prepared
- Make the read-only SEO auditor honor document base URLs and ignore explicitly decorative images.
- Server-render a crawlable product H1 and short product description while retaining the existing client-rendered product interface.
- Shorten product and category title tags without changing product names, descriptions, inventory, or any stored prices.
- Hide empty categories from homepage tiles and storefront navigation until products exist; keep active category URLs intact.
- Restrict shop filters to the five categories confirmed to contain products in the latest production sitemap.

### Protected data
- No Firestore product documents, inventory, product names, or prices are modified by these changes.
