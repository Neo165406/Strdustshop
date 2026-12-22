/* StrDust interactive transparent 3D product-orbit hero.
   Product records and prices are read-only; existing store helpers remain the source of truth. */
(() => {
  const root = document.getElementById("heroVisual");
  const copy = document.querySelector(".hero-editorial .hero-copy");
  if (!root || !copy) return;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const imageOf = product => product.animationImage ? product.images?.[0] : (Array.isArray(product.images) ? product.images.find(Boolean) : "");
  const money = price => typeof formatTaka === "function" ? formatTaka(price) : "৳" + Number(price || 0).toLocaleString("en-BD");

  function render(products, settings = {}) {
    const available = products.filter(p => imageOf(p) && Number(p.stock) !== 0);
    const selectedIds = Array.isArray(settings.heroOrbitProductIds) ? settings.heroOrbitProductIds : [];
    const uploaded = Array.isArray(settings.heroOrbitImages) ? settings.heroOrbitImages.filter(item => item && typeof item.url === "string") : [];
    const selected = uploaded.length ? uploaded.map((item, index) => ({ id: "custom-orbit-" + index, name: "ORBIT OBJECT " + String(index + 1).padStart(2, "0"), images: [item.url], price: 0, animationImage: true, animationMode: item.mode === "3d" ? "3d" : "normal" })) : (selectedIds.length ? available.filter(p => selectedIds.includes(p.id)) : available.filter(p => p.featured).concat(available.filter(p => !p.featured)));
    // Only three objects orbit at once, but they are drawn from a larger pool
    // and swapped out over time so the hero keeps changing.
    const pool = selected.slice(0, 24);
    const items = pool.slice(0, 3);
    let poolCursor = items.length;
    if (!items.length) return;

    root.classList.add("product-showcase", "product-orbit-showcase");
    root.innerHTML = `
      <div class="product-showcase-main ps-orbit-layout">
        <div class="ps-orbit-scene" role="group" aria-label="Interactive 3D product carousel. Drag to rotate.">
          <div class="ps-orbit-glow" aria-hidden="true"></div>
          <div class="ps-orbit-ring ps-ring-one" aria-hidden="true"></div>
          <div class="ps-orbit-ring ps-ring-two" aria-hidden="true"></div>
          <div class="ps-orbit-items"></div>
          <span class="ps-orbit-hint">DRAG TO EXPLORE <span aria-hidden="true">↔</span></span>
        </div>
        <div class="ps-details" aria-live="polite">
          <span class="ps-eyebrow">STRDUST / FEATURED</span>
          <p class="ps-index"></p>
          <h2 class="ps-name"></h2>
          <div class="ps-price"></div>
          <div class="ps-size-area"></div>
          <div class="ps-hero-actions">
            <a class="ps-cta" href="shop.html">VIEW PRODUCT <span aria-hidden="true">↗</span></a>
            <a class="ps-shop-all" href="shop.html">SHOP ALL <span aria-hidden="true">→</span></a>
          </div>
          <div class="ps-orbit-pager" aria-label="Product navigation">
            <button class="ps-prev" type="button" aria-label="Previous product">←</button>
            <span class="ps-counter" aria-live="polite"></span>
            <button class="ps-next" type="button" aria-label="Next product">→</button>
          </div>
        </div>
      </div>`;


    // Keep the primary Shop Now action and add a dedicated Shop All action
    // in the visible hero copy while the compact orbit remains image-focused.
    const heroActions = copy.querySelector(".hero-actions");
    if (heroActions && !heroActions.querySelector(".ps-hero-shop-all")) {
      const shopAll = document.createElement("a");
      shopAll.className = "btn btn-outline ps-hero-shop-all";
      shopAll.href = "shop.html";
      shopAll.innerHTML = 'Shop All <span aria-hidden="true">→</span>';
      heroActions.appendChild(shopAll);
    }

    const scene = root.querySelector(".ps-orbit-scene");
    const orbit = root.querySelector(".ps-orbit-items");
    const name = root.querySelector(".ps-name");
    const price = root.querySelector(".ps-price");
    const indexLabel = root.querySelector(".ps-index");
    const sizes = root.querySelector(".ps-size-area");
    const cta = root.querySelector(".ps-cta");
    const counter = root.querySelector(".ps-counter");
    let current = 0, rotY = -18, rotX = -10, timer = null, animationFrame = null, lastFrame = 0;
    let dragging = false, moved = false, lastX = 0, lastY = 0, visible = true, suppressClickUntil = 0;

    // Place every item around the same orbital ring. The previous
    // Fibonacci-sphere layout put the first and last items on the Y poles
    // (x=z=0), so rotating around Y could never move those two items.
    const points = items.map((p,i) => {
      const theta = (Math.PI * 2 * i) / Math.max(1, items.length);
      return {x:Math.cos(theta),y:0,z:Math.sin(theta)};
    });

    orbit.innerHTML = items.map((p,i) => `
      <button class="ps-orbit-product ${p.animationMode === "3d" ? "is-3d-image" : "is-normal-image"}" type="button" data-index="${i}" aria-label="View ${esc(p.name)}">
        <span class="ps-product-shadow" aria-hidden="true"></span>
        <img src="${esc(typeof optimizedImageUrl === "function" ? optimizedImageUrl(imageOf(p),640) : imageOf(p))}" alt="${esc(p.name || "StrDust product")}" loading="lazy" decoding="async">
      </button>`).join("");

    function positionOrbit() {
      const w = scene.clientWidth || 500;
      const h = scene.clientHeight || 500;
      const radiusX = Math.min(w*.36,260);
      const radiusY = Math.min(h*.30,170);
      const depth = Math.min(w*.24,125);
      const cy=Math.cos(rotY*Math.PI/180), sy=Math.sin(rotY*Math.PI/180);
      const cx=Math.cos(rotX*Math.PI/180), sx=Math.sin(rotX*Math.PI/180);
      orbit.querySelectorAll(".ps-orbit-product").forEach((el,i) => {
        const p=points[i];
        const x=p.x*cy-p.z*sy;
        const z=p.x*sy+p.z*cy;
        const y=p.y*cx-z*sx;
        const zz=p.y*sx+z*cx;
        const scale=.68+((zz+1)/2)*.42;
        const opacity=.48+((zz+1)/2)*.52;
        const selected=i===current;
        el.style.transform=`translate3d(${x*radiusX}px,${y*radiusY}px,${zz*depth}px) translate(-50%,-50%) scale(${selected?scale*1.13:scale})`;
        el.style.zIndex=String(Math.round((zz+1)*100)+(selected?300:0));
        el.style.opacity=String(selected?1:opacity);
        el.classList.toggle("is-selected",selected);
        el.setAttribute("aria-pressed",selected?"true":"false");
      });
    }

    function show(index, rotateTo=true) {
      current=(index+items.length)%items.length;
      const p=items[current];
      name.textContent=p.name || "Featured product";
      price.hidden = !!p.animationImage;
      cta.hidden = !!p.animationImage;
      sizes.hidden = !!p.animationImage;
      price.textContent=p.animationImage ? "" : money(p.price);
      if(p.originalPrice && Number(p.originalPrice)>Number(p.price)){
        const old=document.createElement("del");
        old.textContent=money(p.originalPrice);
        price.appendChild(old);
      }
      indexLabel.textContent=String(current+1).padStart(2,"0")+" / "+String(items.length).padStart(2,"0");
      counter.textContent=String(current+1).padStart(2,"0")+" — "+String(items.length).padStart(2,"0");
      cta.href=typeof productUrl==="function"?productUrl(p):"shop.html";
      sizes.replaceChildren();
      if(Array.isArray(p.sizes)&&p.sizes.length){
        const label=document.createElement("span");
        label.className="ps-size-label";label.textContent="AVAILABLE SIZES";
        const options=document.createElement("div");options.className="ps-size-options";
        p.sizes.forEach(size=>{const chip=document.createElement("span");chip.className="ps-size-chip";chip.textContent=size;options.appendChild(chip);});
        sizes.append(label,options);
      }
      if(rotateTo){
        const point=points[current];
        rotY=Math.atan2(point.x,point.z)*180/Math.PI;
        rotX=Math.atan2(point.y,Math.sqrt(point.x*point.x+point.z*point.z))*180/Math.PI;
      }
      positionOrbit();
    }

    function stop(){
      if(timer)clearInterval(timer);
      timer=null;
      if(animationFrame)cancelAnimationFrame(animationFrame);
      animationFrame=null;
      lastFrame=0;
    }
    function animateOrbit(timestamp){
      if(!visible || document.hidden || dragging || window.matchMedia("(prefers-reduced-motion: reduce)").matches){
        animationFrame=null;lastFrame=0;return;
      }
      if(lastFrame){
        const delta=Math.min(40,timestamp-lastFrame);
        rotY += delta*(Number.isFinite(Number(settings.heroOrbitSpeed)) ? Number(settings.heroOrbitSpeed) : .013);
        positionOrbit();
      }
      lastFrame=timestamp;
      animationFrame=requestAnimationFrame(animateOrbit);
    }
    function start(){
      stop();
      if(visible && !document.hidden && settings.heroOrbitEnabled !== false && !window.matchMedia("(prefers-reduced-motion: reduce)").matches){
        animationFrame=requestAnimationFrame(animateOrbit);
        if(items.length>1 && settings.heroOrbitAutoAdvance !== false)timer=setInterval(()=>{show(current+1,false);rotatePool();},5200);
      }
    }
    function move(step){show(current+step);start();}

    // Swap the slot that just left the front for the next unseen item from the
    // pool (fade out, change image, fade in) so the orbit never repeats the same three.
    function rotatePool(){
      if(pool.length<=items.length)return;
      const slot=(current+items.length-1)%items.length;
      let next=null;
      for(let tries=0;tries<pool.length;tries++){
        const candidate=pool[poolCursor%pool.length];
        poolCursor++;
        if(!items.includes(candidate)){next=candidate;break;}
      }
      if(!next)return;
      const button=orbit.children[slot];
      const img=button&&button.querySelector("img");
      if(!img)return;
      img.style.transition="opacity .35s";
      img.style.opacity="0";
      setTimeout(()=>{
        items[slot]=next;
        const src=typeof optimizedImageUrl==="function"?optimizedImageUrl(imageOf(next),640):imageOf(next);
        img.onload=()=>{img.style.opacity="1";};
        img.src=src;
        img.alt=next.name||"StrDust product";
        button.setAttribute("aria-label","View "+(next.name||"product"));
        button.classList.toggle("is-3d-image",next.animationMode==="3d");
        button.classList.toggle("is-normal-image",next.animationMode!=="3d");
        setTimeout(()=>{img.style.opacity="1";},1500);
      },380);
    }

    orbit.addEventListener("click",event=>{
      const button=event.target.closest(".ps-orbit-product");
      if(!button)return;
      if(moved || Date.now() < suppressClickUntil){moved=false;suppressClickUntil=0;return;}
      show(Number(button.dataset.index));start();
    });
    const dragMove=event=>{
      if(!dragging)return;
      const dx=event.clientX-lastX,dy=event.clientY-lastY;
      if(Math.abs(dx)+Math.abs(dy)>2)moved=true;
      rotY+=dx*.48;rotX=Math.max(-65,Math.min(65,rotX-dy*.38));
      lastX=event.clientX;lastY=event.clientY;positionOrbit();
    };
    const endDrag=()=>{
      if(!dragging)return;
      dragging=false;scene.classList.remove("is-dragging");
      window.removeEventListener("pointermove",dragMove);
      if(moved)suppressClickUntil=Date.now()+350;
      start();
    };
    scene.addEventListener("pointerdown",event=>{
      if(event.pointerType==="mouse" && event.button!==0)return;
      dragging=true;moved=false;lastX=event.clientX;lastY=event.clientY;
      scene.classList.add("is-dragging");
      window.addEventListener("pointermove",dragMove,{passive:true});
      window.addEventListener("pointerup",endDrag,{once:true});
      window.addEventListener("pointercancel",endDrag,{once:true});
      stop();
    });
    root.querySelector(".ps-prev").addEventListener("click",()=>move(-1));
    root.querySelector(".ps-next").addEventListener("click",()=>move(1));
    root.addEventListener("mouseenter",stop);
    root.addEventListener("mouseleave",start);
    root.addEventListener("focusin",stop);
    root.addEventListener("focusout",start);
    document.addEventListener("visibilitychange",start);
    if("IntersectionObserver" in window){
      const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;start();},{threshold:.12});
      observer.observe(root);
    }
    if("ResizeObserver" in window)new ResizeObserver(positionOrbit).observe(scene);
    show(0);start();
  }

  async function boot(){
    try{
      // Prefer the server-rendered initial data so the orbit does not race
      // the homepage DOMContentLoaded handler or make an unnecessary fetch.
      const initial=window.__STRDUST_INITIAL_DATA__;
      const pending=window.__STRDUST_HOME_PRODUCTS__;
      const products=initial && Array.isArray(initial.products) && initial.products.length
        ? initial.products
        : pending ? await pending : await fetchProducts({max:120});
      const featured=products.filter(p=>p.featured);
      let settings = {};
      try { const snapshot = await db.collection("settings").doc("site").get(); if (snapshot.exists) settings = snapshot.data() || {}; }
      catch (settingsError) { console.warn("Orbit settings unavailable:", settingsError); }
      render(featured.length?featured.concat(products.filter(p=>!p.featured)):products, settings);
    }catch(error){console.warn("StrDust 3D product orbit unavailable:",error);}
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});
  else boot();
})();

