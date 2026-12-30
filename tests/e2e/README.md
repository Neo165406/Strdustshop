# StrDustShop browser smoke tests

These Playwright checks are intentionally read-only. They verify that the public homepage, shop, cart, checkout, order-tracking pages, sitemap, and robots.txt respond correctly.

They do not sign in, submit checkout forms, create orders, change products, edit prices, or write to Firestore.

## Run locally

```sh
npm install
npx playwright install chromium
npm test
```

Set `STARDUST_BASE_URL` to test a different deployment:

```sh
STARDUST_BASE_URL=https://your-preview.example npm test
```

The scheduled GitHub Actions workflow runs against the production storefront and uploads the HTML report and failure traces.
