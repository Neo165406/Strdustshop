const { test, expect } = require("@playwright/test");

const publicPages = [
  { path: "/", name: "homepage" },
  { path: "/shop.html", name: "shop" },
  { path: "/cart.html", name: "cart" },
  { path: "/checkout.html", name: "checkout" },
  { path: "/track-order.html", name: "order tracking" },
];

for (const item of publicPages) {
  test(`${item.name} loads as a usable page`, async ({ page, request }) => {
    const response = await request.get(item.path);
    expect(response.status(), `${item.path} should return HTTP 200`).toBe(200);
    expect(response.headers()["content-type"] || "").toContain("text/html");

    const navigation = await page.goto(item.path, { waitUntil: "domcontentloaded" });
    expect(navigation && navigation.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page).toHaveTitle(/\S/);
  });
}

test("sitemap is reachable and contains the store host", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toContain("strdustshop.vercel.app");
  expect(body).toContain("<loc>");
});

test("robots.txt is reachable", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
});
