const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

const SITE_URL = "https://strdustshop.vercel.app";

// Fallback Bengali category labels — used only if a product's category
// isn't recognized. Mirrors the labels in products.js.
const CATEGORY_LABELS = {
  tshirt: "টি-শার্ট",
  gadget: "গ্যাজেট",
  perfume: "পারফিউম",
  pant: "প্যান্ট",
  watch: "ঘড়ি",
  jewelry: "জুয়েলারি",
  footwear: "জুতা",
  trimmer: "ট্রিমার",
};

// Target keyword research, per category — mirrors CATEGORY_KEYWORDS in
// products.js. Kept in sync manually since this runs server-side.
const CATEGORY_KEYWORDS = {
  tshirt: {
    en: ["t-shirt shop dhaka", "buy t-shirt online bangladesh", "printed t-shirt bangladesh", "mens t-shirt online bd"],
    bn: ["টি-শার্ট কিনুন অনলাইনে", "অনলাইন টি-শার্ট শপ বাংলাদেশ"]
  },
  gadget: {
    en: ["gadget shop bangladesh", "buy gadgets online bd", "tech accessories bangladesh"],
    bn: ["গ্যাজেট কিনুন অনলাইনে", "অনলাইন গ্যাজেট শপ"]
  },
  perfume: {
    en: ["best perfume for men in BD", "original perfume price in bangladesh", "long lasting perfume for men in bangladesh", "best winter perfume for men BD", "premium fragrance collection BD", "buy original mens perfume online BD"],
    bn: ["অনলাইন পারফিউম শপ", "অরিজিনাল পারফিউম কালেকশন", "পুরুষদের দীর্ঘস্থায়ী প্রিমিয়াম পারফিউম"]
  },
  pant: {
    en: ["pant shop bangladesh", "buy pants online bd"],
    bn: ["প্যান্ট কিনুন অনলাইনে"]
  },
  watch: {
    en: ["watch price in bangladesh", "buy watch online bd"],
    bn: ["ঘড়ির দাম বাংলাদেশ"]
  },
  jewelry: {
    en: ["jewelry online bd", "imitation jewelry bangladesh"],
    bn: ["জুয়েলারি কিনুন অনলাইনে"]
  },
  trimmer: {
    en: ["buy trimmer online bangladesh", "beard trimmer price in bangladesh", "mens hair trimmer BD"],
    bn: ["ট্রিমার কিনুন অনলাইনে", "দাড়ি কাটার ট্রিমারের দাম বাংলাদেশ"]
  },
  footwear: {
    en: ["tassel loafers for men BD", "mens loafer shoes price in bangladesh", "genuine leather tassel loafers BD", "formal and casual loafers for men BD", "handcrafted leather loafers bangladesh", "best stylish loafers for mens online BD", "chelsea boots BD", "mens chelsea boots price in bangladesh", "black leather chelsea boots for men BD", "premium handcrafted chelsea boots BD", "suede chelsea boots online bangladesh", "best winter chelsea boots for men"],
    bn: ["চামড়ার লোফার জুতা", "টাসেল লোফার জুতা", "প্রিমিয়াম লেদার টাসেল লোফার অনলাইন", "লেদার চেলসি বুট", "পুরুষদের প্রিমিয়াম বুট জুতা", "অনলাইনে শীতের আসল লেদার চেলসি বুট"],
    loafer_en: ["tassel loafers for men BD", "mens loafer shoes price in bangladesh", "genuine leather tassel loafers BD", "formal and casual loafers for men BD", "handcrafted leather loafers bangladesh", "best stylish loafers for mens online BD"],
    loafer_bn: ["চামড়ার লোফার জুতা", "টাসেল লোফার জুতা", "প্রিমিয়াম লেদার টাসেল লোফার অনলাইন"],
    boot_en: ["chelsea boots BD", "mens chelsea boots price in bangladesh", "black leather chelsea boots for men BD", "premium handcrafted chelsea boots BD", "suede chelsea boots online bangladesh", "best winter chelsea boots for men"],
    boot_bn: ["লেদার চেলসি বুট", "পুরুষদের প্রিমিয়াম বুট জুতা", "অনলাইনে শীতের আসল লেদার চেলসি বুট"]
  }
};

// Product-level keyword list. For footwear, picks the loafer or chelsea-boot
// sub-list based on the product name so a specific product doesn't get
// tagged with keywords for the other type. Mirrors productKeywords() in
// products.js.
function productKeywords(p) {
  const c = CATEGORY_KEYWORDS[p.category];
  if (!c) return [p.name, "StrDust"];
  const name = (p.name || "").toLowerCase();
  if (p.category === "footwear" && name.includes("derby")) {
    return [
      "Black Derby shoes", "black derby shoes for men",
      "men's derby shoes Bangladesh", "black formal shoes for men BD",
      "black lace-up shoes price in Bangladesh", "men's office shoes BD",
      "পুরুষদের কালো ডার্বি জুতা", "কালো ফরমাল জুতা",
      "StrDust"
    ];
  }
  let en = c.en, bn = c.bn;
  if (p.category === "footwear") {
    if (name.includes("loafer")) { en = c.loafer_en; bn = c.loafer_bn; }
    else if (name.includes("chelsea") || name.includes("boot")) { en = c.boot_en; bn = c.boot_bn; }
  }
  return [p.name, ...en.slice(0, 4), ...bn.slice(0, 2), "StrDust"];
}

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
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTaka(n) {
  return `৳${Number(n || 0).toLocaleString("en-US")}`;
}

// Turns a product name (Bengali, English, or mixed) into a URL-safe slug.
// Keeps letters from any script and digits, collapses everything else to
// hyphens. Not guaranteed unique on its own — the product id in the path
// is what's actually authoritative for lookups.
function slugify(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

// Swap the value of one specific tag in the static template for the real,
// per-product value. Each replace targets a tag by its unique id attribute
// so this can't accidentally touch an unrelated tag with similar content.
function setTagContent(html, pattern, replacement) {
  return html.replace(pattern, replacement);
}

// product.html rewrites the meta tags in the browser. This puts the SEO
// agent's title/description back whenever that happens.
function seoOverrideScript(p) {
  if (!p.seoTitle && !p.seoDescription) return "";
  const data = JSON.stringify({ t: p.seoTitle || "", d: p.seoDescription || "" }).replace(/</g, "\\u003c");
  return `<script>(function(s){function set(id,v){var e=document.getElementById(id);if(e&&v&&e.getAttribute("content")!==v)e.setAttribute("content",v)}function run(){if(s.t&&document.title!==s.t)document.title=s.t;set("ogTitleTag",s.t);set("twTitleTag",s.t);set("metaDescTag",s.d);set("ogDescTag",s.d);set("twDescTag",s.d)}new MutationObserver(run).observe(document.head,{subtree:true,childList:true,characterData:true,attributes:true});run()})(${data})</script>`;
}

module.exports = async (req, res) => {
  const id = req.query.id;
  const templatePath = path.join(process.cwd(), "product.html");
  let html;

  try {
    html = fs.readFileSync(templatePath, "utf8");
  } catch (err) {
    console.error("Could not read product.html template:", err);
    res.status(500).send("Template not found");
    return;
  }

  // A product detail URL without an id is not a valid product page.
  // Return a real 404 so the generic template cannot be indexed as a product.
  if (!id) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.status(404).send(html);
    return;
  }

  try {
    const db = getFirestore();
    const doc = await db.collection("products").doc(id).get();

    if (!doc.exists) {
      // Unknown product id — serve the fallback template with a 404 status
      // so crawlers know not to index this URL. Client JS still renders
      // the "not found" UI for human visitors.
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("X-Robots-Tag", "noindex, follow");
      res.status(404).send(html);
      return;
    }

    const p = { id: doc.id, ...doc.data() };
    // Product-specific copy for Black Derby; leave the stored product record
    // and all prices untouched while ensuring crawlers and shoppers get useful details.
    if (p.category === "footwear" && String(p.name || "").trim().toLowerCase() === "black derby") {
      p.description = "Black Derby হলো পুরুষদের জন্য কালো textured lace-up Derby-style জুতা। এতে আছে classic closed-lace look, stitched panel detailing এবং chunky grip outsole—যা formal outfit, office wear ও smart-casual পোশাকের সঙ্গে মানানসই। বাংলাদেশের জন্য StrDust থেকে Black Derby Shoes অর্ডার করুন; পণ্যের বর্তমান দাম ও স্টক পেজে দেখুন।";
    }
    const catLabel = CATEGORY_LABELS[p.category] || p.category || "";
    const slug = slugify(p.name);
    const pageUrl = `${SITE_URL}/product/${p.id}${slug ? "/" + encodeURIComponent(slug) : ""}`;
    const productImages = Array.isArray(p.images)
      ? p.images.filter((src) => typeof src === "string" && /^https?:\/\//i.test(src))
      : [];
    const image = productImages[0] || `${SITE_URL}/og-image.jpg`;

    const title = p.seoTitle || (String(p.name || "").trim().toLowerCase() === "black derby"
      ? "Black Derby Shoes for Men in Bangladesh | StrDust"
      : `${p.name} Price in Bangladesh | StrDust`);
    const sourceDesc = p.description
      ? String(p.description).replace(/\s+/g, " ").trim()
      : `${p.name} কিনুন StrDust থেকে।`;
    const hasPrice = p.price !== undefined && p.price !== null && (typeof p.price !== "string" || p.price.trim() !== "") && Number.isFinite(Number(p.price)) && Number(p.price) >= 0;
    const priceText = hasPrice ? formatTaka(p.price) : "";
    const purchaseDetails = hasPrice
      ? `দাম ${priceText}। বাংলাদেশে ক্যাশ অন ডেলিভারি সুবিধা।`
      : "বাংলাদেশে ক্যাশ অন ডেলিভারি সুবিধা।";
    // Keep the current stored price when present; never invent ৳0 for missing data.
    const cleanSource = (hasPrice ? sourceDesc.replace(priceText, "") : sourceDesc).replace(/\s+/g, " ").trim();
    const sourceLimit = Math.max(0, 155 - purchaseDetails.length - 1);
    const shortSource = cleanSource.slice(0, sourceLimit).trimEnd();
    const desc = p.seoDescription || `${shortSource} ${purchaseDetails}`.trim().slice(0, 155);

    const inStock = p.stock === undefined || p.stock > 0;
    const schema = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: p.name,
      description: desc,
      ...(productImages.length ? { image: productImages } : {}),
      sku: p.id,
      brand: { "@type": "Brand", name: "StrDust" },
      category: catLabel,
      ...(hasPrice ? {
        offers: {
          "@type": "Offer",
          url: pageUrl,
          priceCurrency: "BDT",
          price: Number(p.price),
          availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        },
      } : {}),
    };

    const eTitle = escapeHtml(title);
    const eDesc = escapeHtml(desc);
    const eImage = escapeHtml(image);
    const eUrl = escapeHtml(pageUrl);
    const eKeywords = escapeHtml(productKeywords(p).join(", "));

    html = setTagContent(html, /<title id="pageTitleTag">.*?<\/title>/, `<title id="pageTitleTag">${eTitle}</title>`);
    html = setTagContent(html, /<meta name="description" id="metaDescTag" content=".*?">/, `<meta name="description" id="metaDescTag" content="${eDesc}">`);
    html = setTagContent(html, /<meta name="keywords" id="metaKeywordsTag" content=".*?">/, `<meta name="keywords" id="metaKeywordsTag" content="${eKeywords}">`);
    html = setTagContent(html, /<link rel="canonical" id="canonicalTag" href=".*?">/, `<link rel="canonical" id="canonicalTag" href="${eUrl}">`);
    html = setTagContent(html, /<meta property="og:title" id="ogTitleTag" content=".*?">/, `<meta property="og:title" id="ogTitleTag" content="${eTitle}">`);
    html = setTagContent(html, /<meta property="og:description" id="ogDescTag" content=".*?">/, `<meta property="og:description" id="ogDescTag" content="${eDesc}">`);
    html = setTagContent(html, /<meta property="og:image" id="ogImageTag" content=".*?">/, `<meta property="og:image" id="ogImageTag" content="${eImage}">`);
    html = setTagContent(html, /<meta property="og:url" id="ogUrlTag" content=".*?">/, `<meta property="og:url" id="ogUrlTag" content="${eUrl}">`);
    html = setTagContent(html, /<meta name="twitter:title" id="twTitleTag" content=".*?">/, `<meta name="twitter:title" id="twTitleTag" content="${eTitle}">`);
    html = setTagContent(html, /<meta name="twitter:description" id="twDescTag" content=".*?">/, `<meta name="twitter:description" id="twDescTag" content="${eDesc}">`);
    html = setTagContent(html, /<meta name="twitter:image" id="twImageTag" content=".*?">/, `<meta name="twitter:image" id="twImageTag" content="${eImage}">`);
    html = setTagContent(
      html,
      /<script type="application\/ld\+json" id="productSchema"><\/script>/,
      `<script type="application/ld+json" id="productSchema">${JSON.stringify(schema)}</script>`
    );
    const productPayload = JSON.stringify(p).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
    html = html.replace("</head>", () => '<script type="application/json" id="productData">' + productPayload + '</script>' + seoOverrideScript(p) + '</head>');

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // Cache at the edge for 30 min, serve stale for a day while revalidating —
    // same pattern as api/sitemap.js
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
    res.status(200).send(html);
  } catch (err) {
    console.error("Product meta render failed:", err);
    // Do not return a generic product template with HTTP 200 on a backend
    // failure: that can create soft-404/duplicate-indexing signals.
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Cache-Control", "no-store");
    res.status(503).send("Product data is temporarily unavailable.");
  }
};
