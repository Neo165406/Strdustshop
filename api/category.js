const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

const SITE_URL = "https://strdustshop.vercel.app";

const FALLBACK_CATEGORY_IDS = ["tshirt", "gadget", "perfume", "pant", "watch", "jewelry", "footwear", "trimmer"];
const STATIC_PAGES = [
  { loc: "/", changefreq: "daily", priority: "1.0" },
  { loc: "/shop.html", changefreq: "daily", priority: "0.9" },
  { loc: "/contact.html", changefreq: "monthly", priority: "0.3" }
];
function escapeXml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function toDate(value) {
  try {
    if (!value) return null;
    const d = typeof value.toDate === "function" ? value.toDate() : new Date(value);
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  } catch (_) { return null; }
}
function urlEntry(loc, changefreq, priority, lastmod) {
  return "  <url>\n" +
    "    <loc>" + escapeXml(loc) + "</loc>\n" +
    (lastmod ? "    <lastmod>" + lastmod.toISOString() + "</lastmod>\n" : "") +
    "    <changefreq>" + changefreq + "</changefreq>\n" +
    "    <priority>" + priority + "</priority>\n" +
    "  </url>";
}
const CATEGORIES = {
  tshirt: { bn: "টি-শার্ট", en: "T-Shirts", titleBn: "টি-শার্ট অনলাইনে বাংলাদেশে | StrDust", titleEn: "T-Shirts Online in Bangladesh | StrDust", descBn: "StrDust-এর টি-শার্ট ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the T-shirts listed at StrDust. Check each product page for its details and current price." },
  gadget: { bn: "গ্যাজেট", en: "Gadgets", titleBn: "গ্যাজেট অনলাইনে বাংলাদেশে | StrDust", titleEn: "Gadgets Online in Bangladesh | StrDust", descBn: "StrDust-এর গ্যাজেট ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the gadgets listed at StrDust. Check each product page for its details and current price." },
  perfume: { bn: "পারফিউম", en: "Perfume", titleBn: "পারফিউম অনলাইনে বাংলাদেশে | StrDust", titleEn: "Perfume Online in Bangladesh | StrDust", descBn: "StrDust-এর পারফিউম ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the perfumes listed at StrDust. Check each product page for its details and current price." },
  pant: { bn: "প্যান্ট", en: "Pants", titleBn: "প্যান্ট অনলাইনে বাংলাদেশে | StrDust", titleEn: "Pants Online in Bangladesh | StrDust", descBn: "StrDust-এর প্যান্ট ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the pants listed at StrDust. Check each product page for its details and current price." },
  watch: { bn: "ঘড়ি", en: "Watches", titleBn: "ঘড়ি অনলাইনে বাংলাদেশে | StrDust", titleEn: "Watches Online in Bangladesh | StrDust", descBn: "StrDust-এর ঘড়ি ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the watches listed at StrDust. Check each product page for its details and current price." },
  jewelry: { bn: "জুয়েলারি", en: "Jewelry", titleBn: "জুয়েলারি অনলাইনে বাংলাদেশে | StrDust", titleEn: "Jewelry Online in Bangladesh | StrDust", descBn: "StrDust-এর জুয়েলারি ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the jewelry listed at StrDust. Check each product page for its details and current price." },
  footwear: { bn: "জুতা", en: "Footwear", titleBn: "জুতা অনলাইনে বাংলাদেশে | StrDust", titleEn: "Footwear Online in Bangladesh | StrDust", descBn: "StrDust-এর জুতা ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the footwear listed at StrDust. Check each product page for its details and current price." },
  trimmer: { bn: "ট্রিমার", en: "Trimmer", titleBn: "ট্রিমার অনলাইনে বাংলাদেশে | StrDust", titleEn: "Trimmers Online in Bangladesh | StrDust", descBn: "StrDust-এর ট্রিমার ক্যাটাগরির পণ্যগুলো দেখুন। প্রতিটি পণ্যের বিবরণ ও বর্তমান দাম পণ্যের পৃষ্ঠায় পাওয়া যাবে।", descEn: "Browse the trimmers listed at StrDust. Check each product page for its details and current price." }
};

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
        privateKey: normalizeFirebasePrivateKey(privateKey),
      }),
    });
  }

  return admin.firestore();
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function slugify(value) {
  return String(value || "").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
function money(value) {
  return "৳" + Number(value || 0).toLocaleString("en-US");
}
function optimizedImageUrl(src, width = 480) {
  try { const parsed = new URL(String(src || "")); if (parsed.protocol !== "https:" || parsed.hostname !== "i.ibb.co") return src; return "/api/image?url=" + encodeURIComponent(parsed.href) + "&w=" + width; } catch (_) { return src; }
}
function optimizedImageSrcSet(src) {
  try { const parsed = new URL(String(src || "")); if (parsed.protocol !== "https:" || parsed.hostname !== "i.ibb.co") return ""; return [320,480,640,800,960].map(width => optimizedImageUrl(parsed.href,width) + " " + width + "w").join(", "); } catch (_) { return ""; }
}
async function serveSitemap(req, res) {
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


module.exports = async (req, res) => {
  const requestUrl = new URL(req.url || "/category", "https://strdustshop.vercel.app");
  if (requestUrl.searchParams.get("mode") === "sitemap") return serveSitemap(req, res);
  // Vercel rewrites can expose the route parameter either as a query value
  // or retain the original clean path. Support both forms so /category/watch
  // does not fail with "Category not found" when the query is omitted.
  let categoryValue = req.query && req.query.category;
  if (Array.isArray(categoryValue)) categoryValue = categoryValue[0];
  if (!categoryValue && req.url) {
    try {
      const parsedUrl = new URL(req.url, "https://strdustshop.vercel.app");
      categoryValue = parsedUrl.searchParams.get("category");
      if (!categoryValue) {
        const pathParts = parsedUrl.pathname.split("/").filter(Boolean);
        if (pathParts[0] && pathParts[0].toLowerCase() === "category" && pathParts[1]) {
          categoryValue = decodeURIComponent(pathParts[1]);
        }
      }
    } catch (_) {}
  }
  const category = String(categoryValue || "").trim().toLowerCase();
  const config = CATEGORIES[category];
  if (!config) return res.status(404).send("Category not found");
  let template;
  try {
    template = fs.readFileSync(path.join(process.cwd(), "shop.html"), "utf8");
    const db = getFirestore();
    const snap = await db.collection("products")
      .where("category", "==", category)
      .select("name", "category", "images", "price", "originalPrice", "stock", "createdAt")
      .get();
    const matchingDocs = snap.docs;
    if (!matchingDocs.length) {
      res.setHeader("X-Robots-Tag", "noindex, follow");
      return res.status(404).send("This category currently has no products.");
    }
    const products = matchingDocs.map(doc => {
      const data = doc.data() || {};
      return {
        id: doc.id,
        ...data,
        createdAt: data.createdAt && typeof data.createdAt.seconds === "number"
          ? { seconds: data.createdAt.seconds }
          : null
      };
    });
    const cards = products.map(p => {
      const image = p.images && p.images[0] ? '<img src="' + escapeHtml(optimizedImageUrl(p.images[0], 480)) + '"' + (optimizedImageSrcSet(p.images[0]) ? ' srcset="' + escapeHtml(optimizedImageSrcSet(p.images[0])) + '" sizes="(max-width: 640px) 50vw, 25vw"' : "") + ' alt="' + escapeHtml(p.name + " - " + config.bn) + '" width="480" height="480" loading="lazy" decoding="async">' : "";
      const url = SITE_URL + "/product/" + encodeURIComponent(p.id) + (slugify(p.name) ? "/" + encodeURIComponent(slugify(p.name)) : "");
      const out = p.stock !== undefined && p.stock <= 0;
      return '<a href="' + escapeHtml(url) + '" class="card"><div class="card-media">' + image +
        (out ? '<span class="badge badge-out">স্টক নেই</span>' : '') +
        '</div><div class="card-body"><span class="card-cat">' + escapeHtml(config.bn) +
        '</span><span class="card-title">' + escapeHtml(p.name) +
        '</span><div class="card-price-row"><span class="card-price">' + money(p.price) +
        '</span></div></div></a>';
    }).join("");
    // Put the English category keyword first while retaining the Bengali category name.
    const title = config.titleEn + " | " + config.titleBn;
    const canonical = SITE_URL + "/category/" + category;
    const intro = config.descBn;
    let html = template.replace("<head>", '<head>\n<base href="/">').replace("<body>", '<body class="category-page">');
    const breadcrumbHtml = '<nav aria-label="Breadcrumb" style="font-size:12px;color:#647184;margin:0 0 16px;display:flex;gap:8px;flex-wrap:wrap;"><a href="/" style="color:inherit;text-decoration:none;">হোম</a><span aria-hidden="true">›</span><a href="/shop.html" style="color:inherit;text-decoration:none;">সব প্রোডাক্ট</a><span aria-hidden="true">›</span><span aria-current="page">' + escapeHtml(config.bn) + '</span></nav>';
    html = html.replace('<span class="eyebrow" id="pageEyebrow">', breadcrumbHtml + '<span class="eyebrow" id="pageEyebrow">');
    html = html.replace(/<title>.*?<\/title>/, "<title>" + escapeHtml(title) + "</title>");
    html = html.replace(/<meta name="description" content=".*?">/, '<meta name="description" content="' + escapeHtml(config.descBn) + '">');
    html = html.replace(/<link rel="canonical" href=".*?">/, '<link rel="canonical" href="' + canonical + '">');
    html = html.replace(/<meta property="og:title" content=".*?">/, '<meta property="og:title" content="' + escapeHtml(title) + '">');
    html = html.replace(/<meta property="og:description" content=".*?">/, '<meta property="og:description" content="' + escapeHtml(config.descBn) + '">');
    html = html.replace(/<meta property="og:url" content=".*?">/, '<meta property="og:url" content="' + canonical + '">');
    html = html.replace(/<meta name="twitter:title" content=".*?">/, '<meta name="twitter:title" content="' + escapeHtml(title) + '">');
    html = html.replace(/<meta name="twitter:description" content=".*?">/, '<meta name="twitter:description" content="' + escapeHtml(config.descBn) + '">');
    html = html.replace(/<h1[^>]*id="pageTitle"[^>]*>.*?<\/h1>/, '<h1 style="margin:6px 0 10px;font-size:clamp(24px,3.4vw,32px);" id="pageTitle">' + escapeHtml(config.bn) + '</h1>');
    html = html.replace(/<p id="pageIntro"[^>]*>.*?<\/p>/, '<p id="pageIntro" style="max-width:62ch;color:var(--gray-light,#6b7280);font-size:14.5px;line-height:1.6;margin:0 0 24px;">' + escapeHtml(intro) + '</p>');
    html = html.replace('<div class="product-grid" id="shopGrid" style="margin-bottom:64px;"></div>', '<div class="product-grid" id="shopGrid" style="margin-bottom:64px;">' + cards + '</div>');
    const schema = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          name: title,
          url: canonical,
          description: config.descBn,
          isPartOf: { "@type": "WebSite", name: "StrDust", url: SITE_URL + "/" },
          breadcrumb: { "@id": canonical + "#breadcrumb" }
        },
        {
          "@type": "BreadcrumbList",
          "@id": canonical + "#breadcrumb",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "হোম", item: SITE_URL + "/" },
            { "@type": "ListItem", position: 2, name: "সব প্রোডাক্ট", item: SITE_URL + "/shop.html" },
            { "@type": "ListItem", position: 3, name: config.bn, item: canonical }
          ]
        }
      ]
    };
    const categoryProductsJson = JSON.stringify(products)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026");
    html = html.replace("</head>", '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g, "\\u003c") + '</script><script>window.__STRDUST_CATEGORY__=' + JSON.stringify(category) + ';window.__STRDUST_CATEGORY_PRODUCTS__=' + categoryProductsJson + ';</script></head>');
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
    return res.status(200).send(html);
  } catch (error) {
    console.error("Category page server render failed; using client-side product fallback:", error.message);

    // Keep category landing pages usable when the Firebase Admin credential or
    // server-side Firestore read is temporarily unavailable. shop.html already
    // loads products through the public Firebase Web SDK; the category marker
    // makes its existing client renderer filter the correct category.
    try {
      if (!template) throw new Error("Shop template is unavailable");
      const canonical = SITE_URL + "/category/" + category;
      let fallbackHtml = template
        .replace("<head>", '<head>\n<base href="/">')
        .replace("<body>", '<body class="category-page">');
      const title = config.titleEn + " | " + config.titleBn;
      fallbackHtml = fallbackHtml.replace(/<title>.*?<\/title>/, "<title>" + escapeHtml(title) + "</title>");
      fallbackHtml = fallbackHtml.replace(/<meta name="description" content=".*?">/, '<meta name="description" content="' + escapeHtml(config.descBn) + '">');
      fallbackHtml = fallbackHtml.replace(/<link rel="canonical" href=".*?">/, '<link rel="canonical" href="' + canonical + '">');
      fallbackHtml = fallbackHtml.replace(/<meta property="og:title" content=".*?">/, '<meta property="og:title" content="' + escapeHtml(title) + '">');
      fallbackHtml = fallbackHtml.replace(/<meta property="og:description" content=".*?">/, '<meta property="og:description" content="' + escapeHtml(config.descBn) + '">');
      fallbackHtml = fallbackHtml.replace(/<meta property="og:url" content=".*?">/, '<meta property="og:url" content="' + canonical + '">');
      fallbackHtml = fallbackHtml.replace(/<meta name="twitter:title" content=".*?">/, '<meta name="twitter:title" content="' + escapeHtml(title) + '">');
      fallbackHtml = fallbackHtml.replace(/<meta name="twitter:description" content=".*?">/, '<meta name="twitter:description" content="' + escapeHtml(config.descBn) + '">');
      fallbackHtml = fallbackHtml.replace(/<h1[^>]*id="pageTitle"[^>]*>.*?<\/h1>/, '<h1 id="pageTitle">' + escapeHtml(config.bn) + '</h1>');
      fallbackHtml = fallbackHtml.replace(/<p id="pageIntro"[^>]*>.*?<\/p>/, '<p id="pageIntro">' + escapeHtml(config.descBn) + '</p>');
      fallbackHtml = fallbackHtml.replace("</head>", '<script>window.__STRDUST_CATEGORY__=' + JSON.stringify(category) + ';</script></head>');

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
      res.setHeader("X-Category-Data-Mode", "client-fallback");
      return res.status(200).send(fallbackHtml);
    } catch (fallbackError) {
      console.error("Category page fallback failed:", fallbackError.message);
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("Cache-Control", "no-store");
      return res.status(503).send("Category page temporarily unavailable.");
    }
  }
};
