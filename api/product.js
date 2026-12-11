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
  let en = c.en, bn = c.bn;
  if (p.category === "footwear") {
    if (name.includes("loafer")) { en = c.loafer_en; bn = c.loafer_bn; }
    else if (name.includes("chelsea") || name.includes("boot")) { en = c.boot_en; bn = c.boot_bn; }
  }
  return [p.name, ...en.slice(0, 4), ...bn.slice(0, 2), "StrDust"];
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
        privateKey: privateKey.replace(/\\n/g, "\n"),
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

// Shortens text to at most `max` user-perceived characters (graphemes) and
// adds an ellipsis. Plain string slicing can cut a Bengali conjunct or
// vowel sign in half, so this splits on grapheme boundaries when the
// runtime supports Intl.Segmenter and falls back to code points otherwise.
function truncateText(str, max) {
  const s = String(str);
  let parts;
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    parts = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s), (x) => x.segment);
  } else {
    parts = Array.from(s);
  }
  if (parts.length <= max) return s;
  return parts.slice(0, max - 3).join("").trimEnd() + "...";
}

// Swap the value of one specific tag in the static template for the real,
// per-product value. Each replace targets a tag by its unique id attribute
// so this can't accidentally touch an unrelated tag with similar content.
function setTagContent(html, pattern, replacement) {
  return html.replace(pattern, replacement);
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
    const catLabel = CATEGORY_LABELS[p.category] || p.category || "";
    const slug = slugify(p.name);
    const pageUrl = `${SITE_URL}/product/${p.id}${slug ? "/" + encodeURIComponent(slug) : ""}`;
    const productImages = Array.isArray(p.images)
      ? p.images.filter((src) => typeof src === "string" && /^https?:\/\//i.test(src))
      : [];
    const image = productImages[0] || `${SITE_URL}/og-image.jpg`;

    const title = `${p.name} Price in Bangladesh | StrDust`;
    const sourceDesc = p.description
      ? String(p.description).replace(/\s+/g, " ").trim()
      : `${p.name} কিনুন StrDust থেকে।`;
    const purchaseDetails = `দাম ${formatTaka(p.price)}। বাংলাদেশে ডেলিভারি ও ক্যাশ অন ডেলিভারি সুবিধা।`;
    const rawDesc = sourceDesc.includes(formatTaka(p.price))
      ? sourceDesc
      : `${sourceDesc} ${purchaseDetails}`;
    const desc = truncateText(rawDesc, 155);

    const inStock = p.stock === undefined || p.stock > 0;

    // Product + BreadcrumbList in one @graph. Brand is only emitted when the
    // product record actually has one; the store itself is the seller.
    const breadcrumbItems = [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
    ];
    if (p.category) {
      breadcrumbItems.push({
        "@type": "ListItem",
        position: 2,
        name: catLabel,
        item: `${SITE_URL}/category/${encodeURIComponent(p.category)}`,
      });
    }
    breadcrumbItems.push({
      "@type": "ListItem",
      position: breadcrumbItems.length + 1,
      name: p.name,
      item: pageUrl,
    });

    const productSchema = {
      "@type": "Product",
      "@id": `${pageUrl}#product`,
      name: p.name,
      description: desc,
      url: pageUrl,
      ...(productImages.length ? { image: productImages } : {}),
      ...(typeof p.brand === "string" && p.brand.trim() ? { brand: { "@type": "Brand", name: p.brand.trim() } } : {}),
      sku: p.id,
      category: catLabel,
      offers: {
        "@type": "Offer",
        url: pageUrl,
        priceCurrency: "BDT",
        price: p.price,
        availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        seller: { "@type": "Organization", name: "StrDust", url: `${SITE_URL}/` },
      },
    };

    const schema = {
      "@context": "https://schema.org",
      "@graph": [
        productSchema,
        { "@type": "BreadcrumbList", itemListElement: breadcrumbItems },
      ],
    };

    const eTitle = escapeHtml(title);
    const eDesc = escapeHtml(desc);
    const eImage = escapeHtml(image);
    const eUrl = escapeHtml(pageUrl);
    const eKeywords = escapeHtml(productKeywords(p).join(", "));

    // JSON.stringify does not escape "<", so a product name containing
    // "</script>" could break out of the JSON-LD block. Escape it.
    const schemaJson = JSON.stringify(schema).replace(/</g, "\\u003c");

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
      () => `<script type="application/ld+json" id="productSchema">${schemaJson}</script>`
    );

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // Cache at the edge for 30 min, serve stale for a day while revalidating —
    // same pattern as api/sitemap.js
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=86400");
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
