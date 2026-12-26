/* StrDust product slide showcase.
   Products float along a diagonal cascade and slide to the front, with a details
   panel, thumbnails, arrows and a counter (reference-video style).
   Product records and prices are read-only; existing store helpers remain the source of truth.
   Admin settings (settings/site) still work: heroOrbitProductIds, heroOrbitImages,
   heroOrbitEnabled, heroOrbitAutoAdvance. */
(() => {
  "use strict";
  const root = document.getElementById("heroVisual");
  const copy = document.querySelector(".hero-editorial .hero-copy");
  if (!root) return;

  const MAX_ITEMS = 12;
  const AUTOPLAY_MS = 4800;
  const SWAP_MS = 200;

  const reduced = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
  const pad = value => String(value).padStart(2, "0");
  const imageOf = p => (p && Array.isArray(p.images)) ? (p.images.find(Boolean) || "") : "";
  const money = price => typeof formatTaka === "function" ? formatTaka(price) : "৳" + Number(price || 0).toLocaleString("en-US");
  const photo = (p, width) => typeof optimizedImageUrl === "function" ? optimizedImageUrl(imageOf(p), width) : imageOf(p);
  const hrefOf = p => (!p.animationImage && typeof productUrl === "function") ? productUrl(p) : "shop.html";

  // Which products slide: admin-uploaded images, else admin-picked products, else featured first.
  function pickItems(products, settings) {
    const available = products.filter(p => imageOf(p) && Number(p.stock) !== 0);
    const uploaded = Array.isArray(settings.heroOrbitImages)
      ? settings.heroOrbitImages.filter(item => item && typeof item.url === "string" && item.url) : [];
    if (uploaded.length) {
      return uploaded.slice(0, MAX_ITEMS).map((item, index) => ({
        id: "custom-slide-" + index,
        name: "STRDUST " + pad(index + 1),
        images: [item.url],
        price: 0,
        animationImage: true,
        animationMode: item.mode === "3d" ? "3d" : "normal"
      }));
    }
    const ids = Array.isArray(settings.heroOrbitProductIds) ? settings.heroOrbitProductIds : [];
    const chosen = ids.map(id => available.find(p => p.id === id)).filter(Boolean);
    const list = chosen.length
      ? chosen
      : available.filter(p => p.featured).concat(available.filter(p => !p.featured));
    return list.slice(0, MAX_ITEMS);
  }

  function render(items, settings) {
    const n = items.length;
    const autoplayOn = settings.heroOrbitEnabled !== false && settings.heroOrbitAutoAdvance !== false;

    root.classList.remove("has-peek-carousel");
    root.classList.add("product-showcase", "product-slide-showcase");
    root.innerHTML = `
      <div class="product-showcase-main ps-slide-layout">
        <div class="ps-slide-scene" tabindex="0" role="group" aria-roledescription="carousel" aria-label="Featured products. Swipe or use the arrow keys.">
          ${items.map((p, i) => `
            <button class="ps-slide ${p.animationMode === "3d" ? "is-3d-image" : "is-normal-image"}" type="button" data-index="${i}" aria-label="${esc(p.name || "StrDust product")}">
              <span class="ps-slide-shadow" aria-hidden="true"></span>
              <span class="ps-float" style="--d:${(-i * 1.15).toFixed(2)}s">
                <img src="${esc(photo(p, 640))}" alt="${esc(p.name || "StrDust product")}" decoding="async" loading="${i < 3 ? "eager" : "lazy"}"${i === 0 ? ' fetchpriority="high"' : ""} draggable="false">
              </span>
            </button>`).join("")}
        </div>
        <div class="ps-details">
          <span class="ps-eyebrow">STRDUST / FEATURED</span>
          <p class="ps-index"></p>
          <h2 class="ps-name"></h2>
          <div class="ps-price"></div>
          <div class="ps-size-area"></div>
          <div class="ps-hero-actions">
            <a class="ps-cta" href="shop.html">VIEW PRODUCT <span aria-hidden="true">↗</span></a>
            <a class="ps-shop-all" href="shop.html">SHOP ALL <span aria-hidden="true">→</span></a>
          </div>
          <div class="ps-pager" aria-label="Product navigation"${n < 2 ? " hidden" : ""}>
            <button class="ps-prev" type="button" aria-label="Previous product">←</button>
            <span class="ps-counter"></span>
            <button class="ps-next" type="button" aria-label="Next product">→</button>
          </div>
          <div class="ps-thumbs"${n < 2 ? " hidden" : ""}>
            ${items.map((p, i) => `
              <button class="ps-thumb" type="button" data-index="${i}" aria-label="Show ${esc(p.name || "product")}">
                <img src="${esc(photo(p, 320))}" alt="" loading="lazy" decoding="async" draggable="false">
              </button>`).join("")}
          </div>
        </div>
      </div>`;

    // Keep the hero's primary action and add a Shop All action beside it.
    const heroActions = copy && copy.querySelector(".hero-actions");
    if (heroActions && !heroActions.querySelector(".ps-hero-shop-all")) {
      const shopAll = document.createElement("a");
      shopAll.className = "btn btn-outline ps-hero-shop-all";
      shopAll.href = "shop.html";
      shopAll.innerHTML = 'Shop All <span aria-hidden="true">→</span>';
      heroActions.appendChild(shopAll);
    }

    const scene = root.querySelector(".ps-slide-scene");
    const slides = Array.from(root.querySelectorAll(".ps-slide"));
    const thumbs = Array.from(root.querySelectorAll(".ps-thumb"));
    const rail = root.querySelector(".ps-thumbs");
    const details = root.querySelector(".ps-details");
    const name = root.querySelector(".ps-name");
    const price = root.querySelector(".ps-price");
    const indexLabel = root.querySelector(".ps-index");
    const sizes = root.querySelector(".ps-size-area");
    const cta = root.querySelector(".ps-cta");
    const counter = root.querySelector(".ps-counter");

    let current = 0, timer = null, swapTimer = null;
    let visible = true, hovering = false, dragging = false, focused = false;
    let startX = 0, startY = 0, suppressUntil = 0, wheelLock = 0;

    // Place every slide on the cascade: 0 = front, +1/+2 = up-right, -1/-2 = down-left.
    function layout() {
      slides.forEach((el, i) => {
        let offset = i - current;
        if (offset > n / 2) offset -= n;
        else if (offset < -n / 2) offset += n;
        const far = Math.abs(offset) > 2;
        el.dataset.pos = far ? (offset > 0 ? "far-next" : "far-prev") : String(offset);
        el.style.zIndex = String(20 - Math.min(Math.abs(offset), 19));
        el.tabIndex = Math.abs(offset) <= 1 ? 0 : -1;
        el.setAttribute("aria-hidden", far ? "true" : "false");
        el.setAttribute("aria-current", offset === 0 ? "true" : "false");
      });
      thumbs.forEach((thumb, i) => {
        thumb.classList.toggle("active", i === current);
        thumb.setAttribute("aria-current", i === current ? "true" : "false");
      });
      const active = thumbs[current];
      if (active && rail && !rail.hidden) {
        rail.scrollTo({
          left: Math.max(0, active.offsetLeft - (rail.clientWidth - active.offsetWidth) / 2),
          behavior: reduced() ? "auto" : "smooth"
        });
      }
    }

    function fillDetails() {
      const p = items[current];
      const custom = !!p.animationImage;
      name.textContent = p.name || "Featured product";
      price.hidden = custom;
      cta.hidden = custom;
      sizes.hidden = custom;
      price.replaceChildren();
      if (!custom) {
        price.appendChild(document.createTextNode(money(p.price)));
        if (Number(p.originalPrice) > Number(p.price)) {
          const old = document.createElement("del");
          old.textContent = money(p.originalPrice);
          price.appendChild(old);
        }
      }
      indexLabel.textContent = pad(current + 1) + " / " + pad(n);
      counter.textContent = pad(current + 1) + " — " + pad(n);
      cta.href = hrefOf(p);
      sizes.replaceChildren();
      if (!custom && Array.isArray(p.sizes) && p.sizes.length) {
        const label = document.createElement("span");
        label.className = "ps-size-label";
        label.textContent = "AVAILABLE SIZES";
        const options = document.createElement("div");
        options.className = "ps-size-options";
        p.sizes.forEach(size => {
          const chip = document.createElement("span");
          chip.className = "ps-size-chip";
          chip.textContent = size;
          options.appendChild(chip);
        });
        sizes.append(label, options);
      }
    }

    function show(index) {
      const next = ((index % n) + n) % n;
      if (next === current) return;
      current = next;
      layout();
      clearTimeout(swapTimer);
      if (reduced()) { fillDetails(); return; }
      details.classList.add("is-swapping");
      swapTimer = setTimeout(() => {
        fillDetails();
        details.classList.remove("is-swapping");
      }, SWAP_MS);
    }

    function canRun() {
      return autoplayOn && n > 1 && visible && !document.hidden && !hovering && !dragging && !focused && !reduced();
    }
    function stop() { clearInterval(timer); timer = null; }
    function start() {
      stop();
      if (canRun()) timer = setInterval(() => show(current + 1), AUTOPLAY_MS);
    }
    function move(step) { show(current + step); start(); }

    // Tap a neighbour to slide it to the front; tap the front product to open it.
    scene.addEventListener("click", event => {
      const slide = event.target.closest(".ps-slide");
      if (!slide || Date.now() < suppressUntil) return;
      const index = Number(slide.dataset.index);
      if (index === current) {
        if (!items[index].animationImage) window.location.href = hrefOf(items[index]);
      } else {
        show(index);
        start();
      }
    });
    thumbs.forEach(thumb => thumb.addEventListener("click", () => { show(Number(thumb.dataset.index)); start(); }));
    root.querySelector(".ps-prev").addEventListener("click", () => move(-1));
    root.querySelector(".ps-next").addEventListener("click", () => move(1));

    // Swipe / drag.
    const onDragMove = event => {
      if (!dragging) return;
      if (Math.abs(event.clientX - startX) > 8) suppressUntil = Date.now() + 400;
    };
    const onDragEnd = event => {
      window.removeEventListener("pointermove", onDragMove);
      window.removeEventListener("pointerup", onDragEnd);
      window.removeEventListener("pointercancel", onDragEnd);
      if (!dragging) return;
      dragging = false;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (event.type !== "pointercancel" && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
        suppressUntil = Date.now() + 400;
        move(dx < 0 ? 1 : -1);
      } else {
        start();
      }
    };
    scene.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      dragging = true;
      startX = event.clientX;
      startY = event.clientY;
      stop();
      window.addEventListener("pointermove", onDragMove, { passive: true });
      window.addEventListener("pointerup", onDragEnd);
      window.addEventListener("pointercancel", onDragEnd);
    });

    // Trackpad side-scroll and keyboard.
    scene.addEventListener("wheel", event => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && Math.abs(event.deltaX) > 24) {
        event.preventDefault();
        if (Date.now() > wheelLock) {
          wheelLock = Date.now() + 650;
          move(event.deltaX > 0 ? 1 : -1);
        }
      }
    }, { passive: false });
    scene.addEventListener("keydown", event => {
      if (event.key === "ArrowRight") { event.preventDefault(); move(1); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); }
    });

    // Pause while the visitor is interacting, off-screen or in another tab.
    root.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") { hovering = true; stop(); } });
    root.addEventListener("pointerleave", event => { if (event.pointerType === "mouse") { hovering = false; start(); } });
    root.addEventListener("focusin", () => { focused = true; stop(); });
    root.addEventListener("focusout", () => { focused = false; start(); });
    document.addEventListener("visibilitychange", start);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(entries => {
        visible = entries[0].isIntersecting;
        start();
      }, { threshold: 0.12 }).observe(root);
    }

    fillDetails();
    void scene.offsetWidth; // flush styles so the first layout slides in
    layout();
    start();
  }

  function loadSettings() {
    if (typeof db === "undefined") return Promise.resolve({});
    const read = db.collection("settings").doc("site").get()
      .then(snapshot => snapshot.exists ? (snapshot.data() || {}) : {})
      .catch(error => { console.warn("Showcase settings unavailable:", error); return {}; });
    const timeout = new Promise(resolve => setTimeout(() => resolve({}), 1000));
    return Promise.race([read, timeout]);
  }

  async function boot() {
    try {
      // Prefer the server-rendered data so the showcase does not wait on a fetch.
      const initial = window.__STRDUST_INITIAL_DATA__;
      let products;
      if (initial && Array.isArray(initial.showcase) && initial.showcase.length) products = initial.showcase;
      else if (initial && Array.isArray(initial.products) && initial.products.length) products = initial.products;
      else products = await (window.__STRDUST_HOME_PRODUCTS__ || fetchProducts({ max: 120 }));

      const settings = await loadSettings();
      const wanted = Array.isArray(settings.heroOrbitProductIds) ? settings.heroOrbitProductIds : [];
      if (wanted.some(id => !products.some(p => p.id === id)) && typeof fetchProducts === "function") {
        try { products = await fetchProducts({ max: 120 }); } catch (error) { /* keep what we have */ }
      }
      const items = pickItems(products, settings);
      if (items.length) render(items, settings);
    } catch (error) {
      console.warn("StrDust product showcase unavailable:", error);
    }
  }

  // Run after the homepage DOMContentLoaded handler has set __STRDUST_HOME_PRODUCTS__.
  if (document.readyState === "complete") boot();
  else document.addEventListener("DOMContentLoaded", boot, { once: true });
})();
