const admin = require("firebase-admin");

const SITE_URL = "https://strdustshop.vercel.app";

// Only canonical, indexable landing pages belong in the sitemap.
// Category query variants canonicalize to /shop.html; order tracking is
// a utility page rather than a search landing page.
const FALLBACK_CATEGORY_IDS = ["tshirt", "gadget", "perfume", "pant", "watch", "jewelry", "footwear", "trimmer"];

const STATIC_PAGES = [
  { loc: "/", changefreq: "daily", priority: "1.0" },
  { loc: "/shop.html", changefreq: "daily", priority: "0.9" },
  // Public, indexable support page; exclude utility and admin pages.
  { loc: "/contact.html", changefreq: "monthly", priority: "0.3" },
];

function normalizeFirebasePrivateKey(value) {
  let key = String(value || "").replace(/^\uFEFF/, "").trim();

  // Accept either the raw PEM value or a JSON-encoded service-account value.
  if (key.startsWith('"') && key.endsWith('"')) {
    try { key = JSON.parse(key); } catch (_) { key = key.slice(1, -1); }
  }
  if (typeof key === "string" && key.trim().startsWith("{")) {
    const serviceAccount = JSON.parse(key);
    key = serviceAccount.private_key;
  }

  key = String(key || "")
    .replace(/\\+n/g, "\n")
    .replace(/\r\n?/g, "\n")
    .trim();

  if (!/^-----BEGIN (?:PRIVATE KEY|RSA PRIVATE KEY)-----/.test(key) ||
      !/-----END (?:PRIVATE KEY|RSA PRIVATE KEY)-----$/.test(key)) {
    throw new Error("FIREBASE_PRIVATE_KEY must contain a valid PEM private-key block (or service-account JSON)");
  }
  return key;
}

function getFirestore() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Firebase Admin environment variables are not configured");
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        // Vercel env vars may store newline characters as literal \n.
        privateKey: normalizeFirebasePrivateKey(privateKey),
      }),
    });
  }

  return admin.firestore();
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function slugify(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

// Convert a Firestore Timestamp (or Date/ISO string) to a Date, or null when
// the value is missing or invalid. Never guess a date.
function toDate(value) {
  try {
    if (!value) return null;
    const d = typeof value.toDate === "function" ? value.toDate() : new Date(value);
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  } catch (_) {
    return null;
  }
}

function urlEntry(loc, changefreq, priority, lastmod) {
  return "  <url>\n" +
    "    <loc>" + escapeXml(loc) + "</loc>\n" +
    (lastmod ? "    <lastmod>" + lastmod.toISOString() + "</lastmod>\n" : "") +
    "    <changefreq>" + changefreq + "</changefreq>\n" +
    "    <priority>" + priority + "</priority>\n" +
    "  </url>";
}

module.exports = async (req, res) => {
  let productEntries = [];
  let categoryEntries = [];
  let dynamicDataAvailable = false;

  try {
    const db = getFirestore();
    const snapshot = await db.collection("products").get();
    dynamicDataAvailable = true;

    // Newest modification date per category, from verified product timestamps.
    const categoryLastmod = {};

    // Match the product records rendered by the storefront. Preserve all
    // product data and prices; only read IDs, names, category values and
    // updatedAt/createdAt timestamps.
    productEntries = snapshot.docs.map((doc) => {
      const data = doc.data() || {};
      const slug = slugify(data.name);
      const loc = SITE_URL + "/product/" + doc.id +
        (slug ? "/" + encodeURIComponent(slug) : "");
      const lastmod = toDate(data.updatedAt) || toDate(data.createdAt);
      const category = String(data.category || "").trim().toLowerCase();
      if (lastmod && category && (!categoryLastmod[category] || lastmod > categoryLastmod[category])) {
        categoryLastmod[category] = lastmod;
      }
      return urlEntry(loc, "weekly", "0.8", lastmod);
    });

    const availableCategories = new Set(snapshot.docs
      .map((doc) => String((doc.data() || {}).category || "").trim().toLowerCase())
      .filter(Boolean));
    categoryEntries = FALLBACK_CATEGORY_IDS
      .filter((category) => availableCategories.has(category))
      .map((category) => urlEntry(SITE_URL + "/category/" + category, "weekly", "0.7", categoryLastmod[category] || null));
  } catch (err) {
    // Do not let a temporary Firebase configuration/read failure take the
    // entire sitemap offline. Known static and category landing URLs are emitted as fallback;
    // product/category URLs are restored automatically when Firestore works.
    // These category routes have stable, category-specific landing pages and
    // remain crawlable through the client-side product fallback. Keep them in
    // the sitemap even while Firestore is unavailable. Product URLs are
    // intentionally omitted until their IDs can be read from Firestore.
    categoryEntries = FALLBACK_CATEGORY_IDS.map((category) =>
      urlEntry(SITE_URL + "/category/" + category, "weekly", "0.7")
    );
    console.error("Sitemap dynamic data unavailable; serving static fallback:", err.message);
  }

  const staticEntries = STATIC_PAGES.map((page) =>
    urlEntry(SITE_URL + page.loc, page.changefreq, page.priority)
  );
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    staticEntries.concat(categoryEntries, productEntries).join("\n") +
    "\n</urlset>";

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", dynamicDataAvailable
    ? "public, s-maxage=3600, stale-while-revalidate=86400"
    : "public, s-maxage=300, stale-while-revalidate=600");
  res.setHeader("X-Sitemap-Mode", dynamicDataAvailable ? "dynamic" : "static-fallback");
  return res.status(200).send(xml);
};
