/* StrDust centered peek hero carousel. Uses Firestore slides first, then
   the editable homepage hero image and real product photography as fallbacks. */
(() => {
  const root = document.getElementById("heroVisual");
  if (!root) return;
  const esc = value => String(value || "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const getImage = item => item && (item.imageUrl || item.image || item.heroImageUrl || item.url || "");
  const unique = items => {
    const seen = new Set();
    return items.filter(item => item.image && !seen.has(item.image) && seen.add(item.image));
  };

  async function loadSlides() {
    const initial = window.__STRDUST_INITIAL_DATA__;
    if (initial && Array.isArray(initial.slides)) return initial.slides;
    let slides = [];
    const slidesPromise = db.collection("slides").orderBy("order").get().catch(() => null);
    const settingsPromise = window.__STRDUST_HOMEPAGE_SETTINGS__
      || db.collection("siteSettings").doc("homepage").get().then(snap => snap.exists ? (snap.data() || {}) : {}).catch(() => ({}));
    const [slidesSnap, settings] = await Promise.all([slidesPromise, settingsPromise]);
    if (slidesSnap) {
      slides = slidesSnap.docs.map(doc => {
        const data = doc.data() || {};
        return { image:getImage(data), title:data.title || data.name || "StrDust collection", link:data.link || data.href || "shop.html" };
      }).filter(s => s.image);
    }

    const heroImage = settings.heroImageUrl;
    if (heroImage) slides.unshift({
      image:heroImage,
      title:settings.heroImageAlt || settings.heroTitle || "StrDust featured collection",
      link:settings.heroCtaLink || "shop.html"
    });

    if (slides.length < 3) {
      try {
        const products = window.__STRDUST_HOME_PRODUCTS__
          ? await window.__STRDUST_HOME_PRODUCTS__
          : await fetchProducts({ max: 40 });
        products.forEach(product => {
          const image = Array.isArray(product.images) ? product.images.find(Boolean) : "";
          if (image) slides.push({
            image,
            title:product.name || "Featured at StrDust",
            link:typeof productUrl === "function" ? productUrl(product) : "shop.html"
          });
        });
      } catch (error) { /* Keep any configured slides available. */ }
    }
    return unique(slides).slice(0, 10);
  }

  function mount(slides) {
    if (!slides.length) return;
    root.classList.add("has-peek-carousel");
    root.innerHTML = `
      <div class="peek-carousel" aria-label="Featured collections carousel">
        <div class="peek-track">
          ${slides.map((slide,index) => `
            <a class="peek-slide" href="${esc(slide.link)}" aria-label="${esc(slide.title)}">
              <img src="${esc(slide.image)}" alt="${esc(slide.title)}" ${index===0?'fetchpriority="high" decoding="async"':'loading="lazy" decoding="async"'}>
            </a>`).join("")}
        </div>
        <button class="peek-arrow prev" type="button" aria-label="Previous slide">‹</button>
        <button class="peek-arrow next" type="button" aria-label="Next slide">›</button>
        <span class="peek-count" aria-live="polite">01 / ${String(slides.length).padStart(2,"0")}</span>
      </div>`;
    const cards = [...root.querySelectorAll(".peek-slide")];
    const count = root.querySelector(".peek-count");
    const previous = root.querySelector(".peek-arrow.prev");
    const next = root.querySelector(".peek-arrow.next");
    let current = 0, timer = null, startX = 0, startY = 0;

    function render() {
      const total = cards.length;
      cards.forEach((card,index) => {
        const delta = (index-current+total)%total;
        card.classList.remove("is-active","is-prev","is-next","is-hidden");
        if (delta === 0) card.classList.add("is-active");
        else if (delta === 1 || (total > 2 && delta === total-1)) card.classList.add(delta === 1 ? "is-next" : "is-prev");
        else card.classList.add("is-hidden");
        card.setAttribute("aria-hidden", delta === 0 ? "false" : "true");
        card.tabIndex = delta === 0 ? 0 : -1;
      });
      count.textContent = `${String(current+1).padStart(2,"0")} / ${String(total).padStart(2,"0")}`;
    }
    function go(step) { current = (current + step + cards.length) % cards.length; render(); restart(); }
    function stop() { if (timer) clearInterval(timer); timer = null; }
    function restart() {
      stop();
      if (cards.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        timer = setInterval(() => { current=(current+1)%cards.length; render(); }, 4800);
    }
    cards.forEach((card,index) => card.addEventListener("click", event => {
      if (index !== current) { event.preventDefault(); current=index; render(); restart(); }
    }));
    previous.addEventListener("click", () => go(-1));
    next.addEventListener("click", () => go(1));
    root.addEventListener("keydown", event => {
      if (event.key === "ArrowLeft") { event.preventDefault(); go(-1); }
      if (event.key === "ArrowRight") { event.preventDefault(); go(1); }
    });
    const stage = root.querySelector(".peek-carousel");
    stage.addEventListener("touchstart", event => {
      startX=event.touches[0].clientX; startY=event.touches[0].clientY;
    }, {passive:true});
    stage.addEventListener("touchend", event => {
      const dx=event.changedTouches[0].clientX-startX;
      const dy=event.changedTouches[0].clientY-startY;
      if (Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)) go(dx<0?1:-1);
    }, {passive:true});
    stage.addEventListener("mouseenter", stop);
    stage.addEventListener("mouseleave", restart);
    stage.addEventListener("focusin", stop);
    stage.addEventListener("focusout", restart);
    render();
    restart();
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadSlides().then(mount).catch(error => console.warn("Hero carousel unavailable:", error));
  });
})();