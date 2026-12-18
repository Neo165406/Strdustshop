/* StrDust product-led homepage hero carousel.
   Uses the existing cached homepage product list and existing product URL/price helpers. */
(() => {
  const root = document.getElementById("heroVisual");
  const copy = document.querySelector(".hero-editorial .hero-copy");
  if (!root || !copy) return;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const imageOf = product => Array.isArray(product.images) ? product.images.find(Boolean) : "";
  const money = price => typeof formatTaka === "function" ? formatTaka(price) : "৳" + Number(price || 0).toLocaleString("en-BD");

  function render(products) {
    const items = products.filter(p => imageOf(p) && p.stock !== 0).slice(0,12);
    if (!items.length) return;

    // Replace only the hero content. The featured/new-arrival grids below remain intact.
    copy.hidden = true;
    root.classList.add("product-showcase");
    root.innerHTML = `
      <div class="product-showcase-main" aria-label="Featured products">
        <div class="ps-stage">
          <div class="ps-image-wrap"><img class="ps-image" alt="" fetchpriority="high" decoding="async"></div>
          <div class="ps-details" aria-live="polite">
            <span class="ps-eyebrow">STRDUST / FEATURED</span>
            <p class="ps-index"></p>
            <h2 class="ps-name"></h2>
            <div class="ps-price"></div>
            <div class="ps-size-area"></div>
            <a class="ps-cta" href="shop.html">VIEW PRODUCT <span aria-hidden="true">↗</span></a>
          </div>
        </div>
        <div class="ps-footer">
          <div class="ps-thumbnails" aria-label="Choose featured product"></div>
          <div class="ps-controls">
            <span class="ps-counter" aria-live="polite"></span>
            <button class="ps-prev" type="button" aria-label="Previous product">←</button>
            <button class="ps-next" type="button" aria-label="Next product">→</button>
          </div>
        </div>
      </div>`;

    const image = root.querySelector(".ps-image");
    const stage = root.querySelector(".ps-stage");
    const name = root.querySelector(".ps-name");
    const price = root.querySelector(".ps-price");
    const indexLabel = root.querySelector(".ps-index");
    const sizes = root.querySelector(".ps-size-area");
    const cta = root.querySelector(".ps-cta");
    const thumbs = root.querySelector(".ps-thumbnails");
    const counter = root.querySelector(".ps-counter");
    let current = 0, timer = null, visible = true, touchX = 0, touchY = 0;

    thumbs.innerHTML = items.map((p,i) => `
      <button class="ps-thumb" type="button" data-index="${i}" aria-label="Show ${esc(p.name)}">
        <img src="${esc(typeof optimizedImageUrl === "function" ? optimizedImageUrl(imageOf(p),160) : imageOf(p))}" alt="" loading="lazy" decoding="async">
      </button>`).join("");

    function show(index, direction = 1) {
      current = (index + items.length) % items.length;
      const p = items[current];
      const src = imageOf(p);
      stage.classList.remove("is-entering","from-next","from-prev");
      image.src = typeof optimizedImageUrl === "function" ? optimizedImageUrl(src,960) : src;
      const srcset = typeof optimizedImageSrcSet === "function" ? optimizedImageSrcSet(src) : "";
      if (srcset) image.srcset = srcset; else image.removeAttribute("srcset");
      // Restart the entrance animation after the new product image is assigned.
      void stage.offsetWidth;
      stage.classList.add("is-entering",direction > 0 ? "from-next" : "from-prev");
      image.alt = p.name || "StrDust featured product";
      name.textContent = p.name || "Featured product";
      price.textContent = money(p.price);
      if (p.originalPrice && Number(p.originalPrice) > Number(p.price)) {
        const old = document.createElement("del");
        old.textContent = money(p.originalPrice);
        price.appendChild(old);
      }
      indexLabel.textContent = "0" + (current+1) + " / 0" + items.length;
      cta.href = typeof productUrl === "function" ? productUrl(p) : "shop.html";
      sizes.replaceChildren();
      if (Array.isArray(p.sizes) && p.sizes.length) {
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
        sizes.append(label,options);
      }
      thumbs.querySelectorAll(".ps-thumb").forEach((button,i) => {
        button.classList.toggle("active",i === current);
        button.setAttribute("aria-pressed",i === current ? "true" : "false");
      });
      counter.textContent = String(current+1).padStart(2,"0") + " — " + String(items.length).padStart(2,"0");
    }

    function stop(){ if(timer) clearInterval(timer); timer=null; }
    function start(){
      stop();
      if(visible && items.length > 1 && !document.hidden &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        timer=setInterval(() => show(current+1,1),5000);
      }
    }
    function move(step){ show(current+step,step); start(); }

    thumbs.addEventListener("click",event => {
      const button=event.target.closest(".ps-thumb");
      if(!button) return;
      const next=Number(button.dataset.index);
      move((next-current+items.length)%items.length <= items.length/2 ? (next-current+items.length)%items.length : -((current-next+items.length)%items.length));
    });
    root.querySelector(".ps-prev").addEventListener("click",()=>move(-1));
    root.querySelector(".ps-next").addEventListener("click",()=>move(1));
    stage.addEventListener("touchstart",event=>{touchX=event.touches[0].clientX;touchY=event.touches[0].clientY;},{passive:true});
    stage.addEventListener("touchend",event=>{
      const dx=event.changedTouches[0].clientX-touchX,dy=event.changedTouches[0].clientY-touchY;
      if(Math.abs(dx)>40 && Math.abs(dx)>Math.abs(dy)) move(dx<0?1:-1);
    },{passive:true});
    root.addEventListener("mouseenter",stop);
    root.addEventListener("mouseleave",start);
    root.addEventListener("focusin",stop);
    root.addEventListener("focusout",start);
    document.addEventListener("visibilitychange",start);
    if("IntersectionObserver" in window){
      const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;start();},{threshold:.15});
      observer.observe(root);
    }
    show(0,1); start();
  }

  document.addEventListener("DOMContentLoaded", async () => {
    try {
      const products = window.__STRDUST_HOME_PRODUCTS__
        ? await window.__STRDUST_HOME_PRODUCTS__
        : await fetchProducts({max:120});
      const featured = products.filter(p=>p.featured);
      render(featured.length ? featured.concat(products.filter(p=>!p.featured)) : products);
    } catch(error) {
      console.warn("StrDust product showcase unavailable:",error);
    }
  });
})();
