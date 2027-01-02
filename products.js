/* ==========================================================================
   Product fetch + render helpers shared by index / shop / product pages
   ========================================================================== */

// Turns a product name (Bengali, English, or mixed) into a URL-safe slug
// for use in clean product URLs: /product/{id}/{slug}. Keeps letters from
// any script and digits, collapses everything else to hyphens. Shared with
// the server-side copies in api/product.js and api/sitemap.js.
function slugify(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function productUrl(p) {
  const slug = slugify(p.name);
  return `/product/${p.id}${slug ? "/" + encodeURIComponent(slug) : ""}`;
}

/* -------------------------------------------------------------------------
   Target keyword research, per category. Shared with the server-side copy
   in api/product.js. "footwear" carries two sub-lists (loafer_* / boot_*)
   since it covers two distinct product types — productKeywords() below
   picks whichever matches the product's name, falling back to the
   combined en/bn lists for the category page itself.
   ------------------------------------------------------------------------- */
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

// Category-level keyword list, for a category/shop page's <meta name="keywords">.
function categoryKeywords(catId) {
  const c = CATEGORY_KEYWORDS[catId];
  if (!c) return ["StrDust"];
  return [...c.en.slice(0, 6), ...c.bn.slice(0, 3), "StrDust"];
}

// Product-level keyword list. For footwear, picks the loafer or chelsea-boot
// sub-list based on the product name so a specific product doesn't get
// tagged with keywords for the other type.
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

function optimizedImageUrl(src, width = 640) {
  try { const parsed = new URL(String(src || "")); if (parsed.protocol !== "https:" || parsed.hostname !== "i.ibb.co") return src; return "/api/image?url=" + encodeURIComponent(parsed.href) + "&w=" + width; } catch (_) { return src; }
}
function optimizedImageSrcSet(src) {
  try { const parsed = new URL(String(src || "")); if (parsed.protocol !== "https:" || parsed.hostname !== "i.ibb.co") return ""; return [320,480,640,800,960,1200].map(width => optimizedImageUrl(parsed.href,width) + " " + width + "w").join(", "); } catch (_) { return ""; }
}
const PRODUCT_LIST_CACHE_TTL = 30000;
const productListCache = new Map();

// Category landing pages already contain a server-rendered product snapshot.
// Reuse it for the first client render instead of issuing the same Firestore query again.
if (window.__STRDUST_CATEGORY__ && Array.isArray(window.__STRDUST_CATEGORY_PRODUCTS__)) {
  productListCache.set(window.__STRDUST_CATEGORY__, {
    promise: Promise.resolve(window.__STRDUST_CATEGORY_PRODUCTS__),
    expiresAt: Date.now() + PRODUCT_LIST_CACHE_TTL
  });
}

async function fetchProducts({ category = null, sort = "new", max = 60, query = "" } = {}) {
  if (!productListCache.has("__all__") && Array.isArray(window.__STRDUST_INITIAL_PRODUCTS__)) {
    productListCache.set("__all__", { promise: Promise.resolve(window.__STRDUST_INITIAL_PRODUCTS__), expiresAt: Date.now() + PRODUCT_LIST_CACHE_TTL });
  }
  const cacheKey = category || "__all__";
  let cached = productListCache.get(cacheKey);
  if (!cached && category && productListCache.has("__all__")) {
    cached = { promise: productListCache.get("__all__").promise.then(all => all.filter(p => p.category === category)), expiresAt: productListCache.get("__all__").expiresAt };
    productListCache.set(cacheKey, cached);
  }
  if (!cached || cached.expiresAt <= Date.now()) {
    let ref = db.collection("products");
    if (category) ref = ref.where("category", "==", category);
    const promise = ref.get().then(snap =>
      snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))
    );
    cached = { promise, expiresAt: Date.now() + PRODUCT_LIST_CACHE_TTL };
    productListCache.set(cacheKey, cached);
    promise.catch(() => {
      if (productListCache.get(cacheKey) === cached) productListCache.delete(cacheKey);
    });
  }
  let items = (await cached.promise).slice();

  const normalizedQuery = String(query || "").trim().toLocaleLowerCase();
  if (normalizedQuery) {
    items = items.filter(product => {
      const categoryInfo = categoryById(product.category);
      const searchableText = [
        product.name,
        product.description,
        product.category,
        categoryInfo?.label,
        categoryInfo?.bn
      ].filter(Boolean).join(" ").toLocaleLowerCase();
      return searchableText.includes(normalizedQuery);
    });
  }

  if (sort === "price-low") items.sort((a, b) => a.price - b.price);
  else if (sort === "price-high") items.sort((a, b) => b.price - a.price);
  else items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  return items.slice(0, max);
}

async function fetchProductById(id) {
  const doc = await db.collection("products").doc(id).get();
  return doc.exists ? { id: doc.id, ...doc.data() } : null;
}

function productCardHTML(p, index = 99) {
  const img = (p.images && p.images[0]) || "";
  const cat = categoryById(p.category);
  const lang = currentLang();
  const catLabel = lang === "en" ? cat.label : cat.bn;
  const hasDiscount = p.originalPrice && p.originalPrice > p.price;
  const out = p.stock !== undefined && p.stock <= 0;
  const outLabel = lang === "en" ? "Out of Stock" : "স্টক নেই";
  const saleLabel = lang === "en" ? "Sale" : "সেল";
  const addLabel = lang === "en" ? "Add to cart" : "কার্টে যোগ করুন";
  return `
    <a href="${productUrl(p)}" class="card">
      <div class="card-media">
        ${img ? `<img src="${optimizedImageUrl(img, index < 2 ? 640 : 480)}"${optimizedImageSrcSet(img) ? ` srcset="${optimizedImageSrcSet(img)}" sizes="(max-width: 640px) 50vw, 25vw"` : ""} alt="${p.name}" loading="${index < 2 ? "eager" : "lazy"}" decoding="async"${index < 2 ? ' fetchpriority="high"' : ""}>` : `<div class="skeleton" style="position:absolute;inset:0;"></div>`}
        ${out ? `<span class="badge badge-out">${outLabel}</span>` : hasDiscount ? `<span class="badge badge-aqua">${saleLabel}</span>` : ""}
        <span class="card-quickadd" onclick="event.preventDefault(); event.stopPropagation(); quickAdd('${p.id}')" aria-label="${addLabel}">+</span>
      </div>
      <div class="card-body">
        <span class="card-cat">${catLabel}</span>
        <span class="card-title">${p.name}</span>
        <div class="card-price-row">
          <span class="card-price">${formatTaka(p.price)}</span>
          ${hasDiscount ? `<span class="card-price-old">${formatTaka(p.originalPrice)}</span>` : ""}
        </div>
      </div>
    </a>`;
}

async function quickAdd(productId) {
  const p = await fetchProductById(productId);
  if (p) addToCart(p, 1);
}

function renderGrid(container, items, emptyMsg = "এখানে এখনো কোনো প্রোডাক্ট নেই") {
  if (!items.length) {
    container.innerHTML = `<div class="empty-state"><h3>কিছু পাওয়া যায়নি</h3><p>${emptyMsg}</p></div>`;
    return;
  }
  container.innerHTML = items.map((item, index) => productCardHTML(item, index)).join("");
}

function renderSkeletons(container, count = 8) {
  container.innerHTML = Array.from({ length: count })
    .map(() => `<div class="card"><div class="skeleton" style="aspect-ratio:1;"></div><div style="padding:14px;"><div class="skeleton" style="height:12px;width:60%;margin-bottom:8px;"></div><div class="skeleton" style="height:14px;width:85%;"></div></div></div>`)
    .join("");
}

/* -------------------------------------------------------------------------
   Product detail navigation prefetch
   ------------------------------------------------------------------------- */

// Warm the server-rendered product document when a shopper shows intent to
// open a card. The actual link remains a normal anchor, so direct links,
// open-in-new-tab, browser history, and SEO URLs keep working.
const prefetchedProductPages = new Set();

function prefetchProductDetail(anchor) {
  if (!anchor || !anchor.matches("a.card[href^='/product/']")) return;
  const href = anchor.getAttribute("href");
  if (!href || prefetchedProductPages.has(href)) return;
  if (navigator.connection && navigator.connection.saveData) return;

  prefetchedProductPages.add(href);
  const link = document.createElement("link");
  link.rel = "prefetch";
  link.as = "document";
  link.href = href;
  link.crossOrigin = "same-origin";
  document.head.appendChild(link);
}

document.addEventListener("pointerover", event => {
  if (event.pointerType !== "mouse") return;
  const anchor = event.target.closest && event.target.closest("a.card[href^='/product/']");
  if (anchor) prefetchProductDetail(anchor);
}, { passive: true });

document.addEventListener("touchstart", event => {
  const anchor = event.target.closest && event.target.closest("a.card[href^='/product/']");
  if (anchor) prefetchProductDetail(anchor);
}, { passive: true });

/* -------------------------------------------------------------------------
   Mobile nav toggle — shared across every storefront page
   ------------------------------------------------------------------------- */
// Navigation is initialized by the shared mobile-menu.js on every page.
/* -------------------------------------------------------------------------
   Hero slider — homepage only. Reads slides from Firestore "slides"
   collection if present, otherwise falls back to defaults below.
   ------------------------------------------------------------------------- */
async function initHeroSlider() {
  const track = document.getElementById("sliderTrack");
  const dotsWrap = document.getElementById("sliderDots");
  if (!track) return;

  let slides = [];
  try {
    const snap = await db.collection("slides").orderBy("order").get();
    slides = snap.docs.map(d => d.data());
  } catch (e) { /* collection may not exist yet — fall back below */ }

  if (!slides.length) {
    slides = [
      { image: "", eyebrow: "নতুন এসেছে", title: "নতুন কালেকশনে সব ক্যাটাগরি এক জায়গায়" },
      { image: "", eyebrow: "ফ্রি হোম ডেলিভারি", title: "ঢাকার ভেতরে ১-৩ দিনে ডেলিভারি" },
      { image: "", eyebrow: "COD সুবিধা", title: "হাতে পেয়ে টাকা দিন, ঝুঁকি নেই" }
    ];
  }

  track.innerHTML = slides.map((s, i) => `
    <div class="slide ${i === 0 ? "active" : ""}" style="${s.image ? `background-image:url('${s.image}')` : `background:linear-gradient(135deg,#0A8F76,#0B1210)`}">
      <div class="slide-content">
        <span class="eyebrow">${s.eyebrow || ""}</span>
        <h3>${s.title || ""}</h3>
      </div>
    </div>`).join("");

  dotsWrap.innerHTML = slides.map((_, i) => `<button class="${i === 0 ? "active" : ""}" data-i="${i}"></button>`).join("");

  let current = 0;
  const slideEls = track.querySelectorAll(".slide");
  const dotEls = dotsWrap.querySelectorAll("button");

  function goTo(i) {
    const priorIndex = current;
    slideEls.forEach((el, idx) => {
      el.classList.remove("active", "prev");
      if (idx === priorIndex) el.classList.add("prev");
    });
    dotEls[current].classList.remove("active");
    current = i;
    slideEls[current].classList.add("active");
    dotEls[current].classList.add("active");
  }

  dotEls.forEach(dot => dot.addEventListener("click", () => goTo(Number(dot.dataset.i))));

  if (slides.length > 1) {
    setInterval(() => goTo((current + 1) % slides.length), 5000);
  }
}
function buildCategoryGrid() {
  const grid = document.getElementById("categoryGrid");
  if (!grid) return;
  const lang = currentLang();
  // Do not promote categories with no inventory on the public homepage.
  grid.innerHTML = CATEGORIES.filter(cat => cat.id !== "gadget").map(cat => {
    const label = lang === "en" ? cat.label : cat.bn;
    return `<a href="/category/${cat.id}" class="cat-grid-item">
      <img src="${cat.thumb || ''}" alt="${label}" onerror="this.style.display='none'">
      <span>${label}</span>
    </a>`;
  }).join("");
}
