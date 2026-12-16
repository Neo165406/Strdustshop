const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

const CATEGORY_LABELS = {
  tshirt: { bn: "টি-শার্ট", en: "T-Shirts" },
  gadget: { bn: "গ্যাজেট", en: "Gadgets" },
  perfume: { bn: "পারফিউম", en: "Perfume" },
  pant: { bn: "প্যান্ট", en: "Pants" },
  watch: { bn: "ঘড়ি", en: "Watches" },
  jewelry: { bn: "জুয়েলারি", en: "Jewelry" },
  footwear: { bn: "জুতা", en: "Footwear" },
  trimmer: { bn: "ট্রিমার", en: "Trimmers" }
};

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slugify(value) {
  return String(value || "").trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "").slice(0, 60);
}

function optimizedImageUrl(source, width) {
  try {
    const parsed = new URL(String(source || ""));
    if (parsed.protocol !== "https:" || parsed.hostname !== "i.ibb.co") return source;
    return "/api/image?url=" + encodeURIComponent(parsed.href) + "&w=" + width;
  } catch (_) {
    return source;
  }
}

function optimizedImageSrcSet(source) {
  try {
    const parsed = new URL(String(source || ""));
    if (parsed.protocol !== "https:" || parsed.hostname !== "i.ibb.co") return "";
    return [320, 480, 640, 800, 960, 1200]
      .map(width => optimizedImageUrl(parsed.href, width) + " " + width + "w")
      .join(", ");
  } catch (_) {
    return "";
  }
}

function formatTaka(amount) {
  return "৳" + Number(amount || 0).toLocaleString("en-BD");
}

function renderCard(product, index) {
  const image = Array.isArray(product.images) ? product.images[0] : "";
  const imageWidth = index < 2 ? 640 : 480;
  const optimized = image ? optimizedImageUrl(image, imageWidth) : "";
  const srcSet = image ? optimizedImageSrcSet(image) : "";
  const category = CATEGORY_LABELS[product.category] || { bn: product.category || "", en: product.category || "" };
  const outOfStock = product.stock !== undefined && product.stock <= 0;
  const discount = product.originalPrice && product.originalPrice > product.price;
  const imageMarkup = image
    ? '<img src="' + escapeHtml(optimized) + '"' +
      (srcSet ? ' srcset="' + escapeHtml(srcSet) + '" sizes="(max-width: 760px) 50vw, 33vw"' : "") +
      ' alt="' + escapeHtml(product.name) + '" width="640" height="640"' +
      ' loading="' + (index < 2 ? "eager" : "lazy") + '" decoding="async"' +
      (index < 2 ? ' fetchpriority="high"' : "") + '>'
    : '<div class="skeleton" style="position:absolute;inset:0;"></div>';

  return '<a href="/product/' + encodeURIComponent(product.id) +
    (slugify(product.name) ? "/" + encodeURIComponent(slugify(product.name)) : "") +
    '" class="card"><div class="card-media">' + imageMarkup +
    (outOfStock ? '<span class="badge badge-out">স্টক নেই</span>' :
      discount ? '<span class="badge badge-aqua">সেল</span>' : "") +
    '</div><div class="card-body"><span class="card-cat">' + escapeHtml(category.bn) +
    '</span><span class="card-title">' + escapeHtml(product.name) +
    '</span><div class="card-price-row"><span class="card-price">' + formatTaka(product.price) +
    '</span>' + (discount ? '<span class="card-price-old">' + formatTaka(product.originalPrice) + '</span>' : "") +
    '</div></div></a>';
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
    .replace(/\\\\+n/g, "\n")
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
  if (!projectId || !clientEmail || !privateKey) throw new Error("Firebase Admin environment variables are not configured");
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey: normalizeFirebasePrivateKey(privateKey)
      })
    });
  }
  return admin.firestore();
}

module.exports = async (req, res) => {
  try {
    const template = fs.readFileSync(path.join(process.cwd(), "shop.html"), "utf8");
    const db = getFirestore();
    const snapshot = await db.collection("products")
      .select("name", "description", "category", "images", "price", "originalPrice", "stock", "createdAt")
      .get();

    const products = snapshot.docs.map(doc => {
      const data = doc.data() || {};
      const createdAt = data.createdAt && typeof data.createdAt.seconds === "number"
        ? { seconds: data.createdAt.seconds }
        : null;
      return {
        id: doc.id,
        name: data.name || "",
        description: data.description || "",
        category: data.category || "",
        images: Array.isArray(data.images) ? data.images : [],
        price: data.price,
        originalPrice: data.originalPrice,
        stock: data.stock,
        createdAt
      };
    });

    const requestUrl = new URL(req.url || "/shop.html", "https://strdustshop.vercel.app");
    const category = requestUrl.searchParams.get("category") || "";
    const query = (requestUrl.searchParams.get("q") || "").trim().toLocaleLowerCase();
    const sort = requestUrl.searchParams.get("sort") || "new";
    let visibleProducts = products.filter(product => !category || product.category === category);

    if (query) {
      visibleProducts = visibleProducts.filter(product =>
        [product.name, product.description, product.category]
          .filter(Boolean).join(" ").toLocaleLowerCase().includes(query)
      );
    }

    if (sort === "price-low") visibleProducts.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    else if (sort === "price-high") visibleProducts.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    else visibleProducts.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    visibleProducts = visibleProducts.slice(0, 100);

    const payload = JSON.stringify(products)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026");

    let html = template.replace(
      '<div class="product-grid" id="shopGrid" style="margin-bottom:64px;"></div>',
      '<div class="product-grid" id="shopGrid" data-server-rendered="true" style="margin-bottom:64px;">' +
        visibleProducts.map(renderCard).join("") + '</div>'
    );

    const firstImage = visibleProducts.find(product => Array.isArray(product.images) && product.images[0]);
    if (firstImage) {
      const preloadUrl = optimizedImageUrl(firstImage.images[0], 640);
      const preloadSrcSet = optimizedImageSrcSet(firstImage.images[0]);
      html = html.replace("</head>",
        '<link rel="preload" as="image" href="' + escapeHtml(preloadUrl) + '"' +
        (preloadSrcSet ? ' imagesrcset="' + escapeHtml(preloadSrcSet) +
          '" imagesizes="(max-width: 760px) 50vw, 33vw"' : "") +
        ' fetchpriority="high"></head>');
    }

    html = html.replace(
      "</head>",
      '<script>window.__STRDUST_INITIAL_PRODUCTS__=' + payload + ';</script></head>'
    );

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).send(html);
  } catch (error) {
    console.error("Shop page render failed:", error.message);
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).send("Shop page is temporarily unavailable.");
  }
};
