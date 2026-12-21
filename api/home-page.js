const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

const CATEGORIES = [
  { id:"tshirt", label:"T-Shirt", bn:"টি-শার্ট", icon:"👕" },
  { id:"gadget", label:"Gadgets", bn:"গ্যাজেট", icon:"🎧" },
  { id:"perfume", label:"Perfume", bn:"পারফিউম", icon:"🧴" },
  { id:"pant", label:"Pants", bn:"প্যান্ট", icon:"👖" },
  { id:"watch", label:"Watches", bn:"ঘড়ি", icon:"⌚" },
  { id:"jewelry", label:"Jewelry", bn:"জুয়েলারি", icon:"💎" },
  { id:"footwear", label:"Footwear", bn:"জুতা", icon:"👞" },
  { id:"trimmer", label:"Trimmer", bn:"ট্রিমার", icon:"🪒" }
];
let memoryCache = null;
let memoryCacheUntil = 0;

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

function dbInstance() {
  const { FIREBASE_PROJECT_ID:projectId, FIREBASE_CLIENT_EMAIL:clientEmail, FIREBASE_PRIVATE_KEY:privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) throw new Error("Firebase Admin environment variables are not configured");
  if (!admin.apps.length) admin.initializeApp({ credential:admin.credential.cert({ projectId, clientEmail, privateKey:normalizeFirebasePrivateKey(privateKey) }) });
  return admin.firestore();
}
function esc(v) {
  return String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function slug(v) {
  return String(v || "").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-+|-+$/g,"").slice(0,60);
}
function url(p) { return "/product/" + encodeURIComponent(p.id) + (slug(p.name) ? "/" + encodeURIComponent(slug(p.name)) : ""); }
function taka(v) { return "৳" + Number(v || 0).toLocaleString("en-US"); }
function imageUrl(src,width=640) {
  try {
    const parsed=new URL(String(src||""));
    if(parsed.protocol!=="https:"||parsed.hostname!=="i.ibb.co") return src;
    return "/api/image?url="+encodeURIComponent(parsed.href)+"&w="+width;
  } catch(_) { return src; }
}
function imageSrcSet(src) {
  try {
    const parsed=new URL(String(src||""));
    if(parsed.protocol!=="https:"||parsed.hostname!=="i.ibb.co") return "";
    return [320,480,640,800,960,1200].map(w=>imageUrl(parsed.href,w)+" "+w+"w").join(", ");
  } catch(_) { return ""; }
}
function normalizeDoc(doc) {
  const p = { id:doc.id, ...doc.data() };
  if (p.createdAt && typeof p.createdAt.toDate === "function") p.createdAt = { seconds:p.createdAt.seconds || Math.floor(p.createdAt.toDate().getTime()/1000) };
  return p;
}
function clientProduct(p) {
  return {
    id:p.id, name:p.name, category:p.category,
    images:Array.isArray(p.images)?p.images.filter(Boolean).slice(0,1):[],
    price:p.price, originalPrice:p.originalPrice, stock:p.stock,
    featured:p.featured===true, bestSeller:p.bestSeller===true
  };
}
function card(p,i) {
  const img = Array.isArray(p.images) ? p.images.find(Boolean) : "";
  const cat = CATEGORIES.find(c => c.id === p.category);
  const sale = Number(p.originalPrice) > Number(p.price);
  const out = p.stock !== undefined && Number(p.stock) <= 0;
  return '<a href="'+esc(url(p))+'" class="card"><div class="card-media">'+
    (img ? '<img src="'+esc(imageUrl(img,i<2?640:480))+'"'+(imageSrcSet(img)?' srcset="'+esc(imageSrcSet(img))+'" sizes="(max-width: 640px) 50vw, 25vw"':'')+' alt="'+esc(p.name)+'" loading="'+(i<2?"eager":"lazy")+'" decoding="async"'+(i<2?' fetchpriority="high"':'')+'>' : '<div class="skeleton" style="position:absolute;inset:0;"></div>')+
    (out?'<span class="badge badge-out">স্টক নেই</span>':sale?'<span class="badge badge-aqua">সেল</span>':"")+
    '<span class="card-quickadd" onclick="event.preventDefault();event.stopPropagation();quickAdd(\''+esc(p.id)+'\')" aria-label="কার্টে যোগ করুন">+</span></div>'+
    '<div class="card-body"><span class="card-cat">'+esc(cat?cat.bn:p.category||"")+'</span><span class="card-title">'+esc(p.name)+'</span><div class="card-price-row"><span class="card-price">'+taka(p.price)+'</span>'+
    (sale?'<span class="card-price-old">'+taka(p.originalPrice)+'</span>':"")+'</div></div></a>';
}
function tile(c,products) {
  const p=products.find(x=>x.category===c.id&&Array.isArray(x.images)&&x.images.some(Boolean));
  const img=p&&p.images.find(Boolean);
  return '<a class="category-image-tile" href="/category/'+c.id+'">'+(img?'<img src="'+esc(imageUrl(img,480))+'"'+(imageSrcSet(img)?' srcset="'+esc(imageSrcSet(img))+'" sizes="(max-width: 640px) 45vw, 25vw"':'')+' alt="'+esc(c.label)+' at StrDust" loading="lazy" decoding="async">':'<span class="category-fallback">'+c.icon+'</span>')+
    '<span class="category-tile-shade"><span class="category-tile-label">'+c.bn+'</span><span class="category-tile-arrow">↗</span></span></a>';
}
function carousel(slides) {
  if (!slides.length) return "";
  const list=slides.slice(0,10);
  return '<div class="peek-carousel" aria-label="Featured collections carousel"><div class="peek-track">'+list.map((s,i)=>
    '<a class="peek-slide'+(i===0?' is-active':'')+'" href="'+esc(s.link||"/shop.html")+'" aria-label="'+esc(s.title||"StrDust collection")+'"><img src="'+esc(imageUrl(s.image,1200))+'"'+(imageSrcSet(s.image)?' srcset="'+esc(imageSrcSet(s.image))+'" sizes="(max-width: 768px) 100vw, 60vw"':'')+' alt="'+esc(s.title||"StrDust collection")+'" '+(i===0?'loading="eager" fetchpriority="high"':'loading="lazy"')+' decoding="async"></a>'
  ).join("")+'</div><button class="peek-arrow prev" type="button" aria-label="Previous slide">‹</button><button class="peek-arrow next" type="button" aria-label="Next slide">›</button><span class="peek-count">01 / '+String(list.length).padStart(2,"0")+'</span></div>';
}
function safeJson(v) { return JSON.stringify(v).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026"); }

async function getData() {
  const db=dbInstance();
  const [productsSnap,settingsSnap,slidesSnap]=await Promise.all([
    db.collection("products").select("name","category","images","price","originalPrice","stock","featured","bestSeller","createdAt").get(),
    db.collection("siteSettings").doc("homepage").get(),
    db.collection("slides").orderBy("order").get().catch(()=>null)
  ]);
  const products=productsSnap.docs.map(normalizeDoc).sort((a,b)=>(b.createdAt&&b.createdAt.seconds||0)-(a.createdAt&&a.createdAt.seconds||0));
  const settings=settingsSnap.exists?settingsSnap.data()||{}:{};
  let slides=slidesSnap?slidesSnap.docs.map(d=>{const s=d.data()||{};return {image:s.imageUrl||s.image||s.heroImageUrl||s.url||"",title:s.title||s.name||"StrDust collection",link:s.link||s.href||"/shop.html"};}).filter(s=>s.image):[];
  if(settings.heroImageUrl) slides.unshift({image:settings.heroImageUrl,title:settings.heroImageAlt||settings.heroTitle||"StrDust featured collection",link:settings.heroCtaLink||"/shop.html"});
  if(slides.length<3) products.forEach(p=>{const image=Array.isArray(p.images)?p.images.find(Boolean):"";if(image)slides.push({image,title:p.name||"Featured at StrDust",link:url(p)});});
  const seen=new Set(); slides=slides.filter(s=>!seen.has(s.image)&&seen.add(s.image)).slice(0,10);
  return {products,settings,slides,bestSellers:products.filter(p=>p.bestSeller===true).slice(0,8)};
}

module.exports=async(req,res)=>{
  const file=path.join(process.cwd(),"templates","index.html");
  let html;
  try { html=fs.readFileSync(file,"utf8"); }
  catch(e) { console.error("Homepage template missing",e); return res.status(500).send("Homepage template unavailable."); }
  try {
    let data=memoryCache&&memoryCacheUntil>Date.now()?memoryCache:null;
    if(!data) {
      const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error("Homepage Firestore timeout")),2800));
      data=await Promise.race([getData(),timeout]);
      memoryCache=data; memoryCacheUntil=Date.now()+30000;
    }
    const latest=data.products.slice(0,4);
    const featured=data.products.filter(p=>p.featured).slice(0,4);
    const featuredItems=featured.length?featured:latest;
    html=html.replace('<div class="category-image-grid" id="categoryImageGrid"></div>','<div class="category-image-grid" id="categoryImageGrid">'+CATEGORIES.filter(c=>data.products.some(p=>p.category===c.id)).map(c=>tile(c,data.products)).join("")+'</div>');
    html=html.replace('<div class="product-grid" id="featuredGrid"></div>','<div class="product-grid" id="featuredGrid">'+featuredItems.map(card).join("")+'</div>');
    html=html.replace('<div class="product-grid" id="newGrid"></div>','<div class="product-grid" id="newGrid">'+latest.map(card).join("")+'</div>');
    html=html.replace('<div class="hero-visual" id="heroVisual">','<div class="hero-visual has-peek-carousel" id="heroVisual">'+carousel(data.slides));
    if(data.settings.heroTitle) html=html.replace(/(<h1 id="heroTitle">)[\s\S]*?(<\/h1>)/,(m,before,after)=>before+esc(data.settings.heroTitle)+after);
    if(data.settings.heroSubtitle) html=html.replace(/(<p class="hero-sub" id="heroSubtitle">)[\s\S]*?(<\/p>)/,(m,before,after)=>before+esc(data.settings.heroSubtitle)+after);
    if(data.settings.heroCtaText) html=html.replace(/(<a href=")[^"]*(" class="btn btn-hero" id="heroCta">)[\s\S]*?(<\/a>)/,(m,before,middle,after)=>before+esc(data.settings.heroCtaLink||"/shop.html")+middle+esc(data.settings.heroCtaText)+' <span>→</span>'+after);
    const heroImage=data.slides[0]&&data.slides[0].image;
    const heroPreload=heroImage?'<link rel="preload" as="image" href="'+esc(imageUrl(heroImage,1200))+'" fetchpriority="high">\n':"";
    const initialProducts=[...data.products.filter(p=>p.featured===true),...data.products.filter(p=>p.featured!==true)].slice(0,12);
    const heroFallback=data.products.find(p=>Array.isArray(p.images)&&p.images.some(Boolean));
    if(heroFallback&&!initialProducts.some(p=>p.id===heroFallback.id)) initialProducts.push(heroFallback);
    const initialData={
      products:initialProducts.map(clientProduct),
      settings:{
        heroTitle:data.settings.heroTitle||"",
        heroSubtitle:data.settings.heroSubtitle||"",
        heroCtaText:data.settings.heroCtaText||"",
        heroCtaLink:data.settings.heroCtaLink||"",
        heroImageUrl:data.settings.heroImageUrl||"",
        heroImageAlt:data.settings.heroImageAlt||""
      },
      slides:data.slides,
      bestSellers:data.bestSellers.map(clientProduct)
    };
    html=html.replace("</head>",heroPreload+"<script>window.__STRDUST_INITIAL_DATA__="+safeJson(initialData)+";</script>\n</head>");
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.setHeader("Cache-Control","public, s-maxage=60, stale-while-revalidate=600");
    return res.status(200).send(html);
  } catch(e) {
    console.error("Homepage SSR fallback:",e.message);
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.setHeader("Cache-Control","public, s-maxage=10, stale-while-revalidate=30");
    return res.status(200).send(html);
  }
};
