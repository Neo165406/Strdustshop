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
- Production merge: not performed. GitHub reported the PR as not mergeable at creation, and required-review/branch-protection policy could not be positively verified.

### Outstanding items
- PR #16 remains separate; its Vercel status was successful, but required-review/branch-protection policy was not positively verified. Do not merge without that confirmation.
- Gender-based menu filters remain unimplemented because the actual product gender field and semantics have not been verified. The malformed perfume submenu destinations therefore remain unchanged rather than sending visitors to misleading filtered results.
- Recheck the live search experience and structured data when production DNS/browser access is available.
