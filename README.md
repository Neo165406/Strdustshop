# StrDust — সেটআপ গাইড

মাল্টি-ক্যাটাগরি স্টোর: টি-শার্ট, গ্যাজেট, পারফিউম, প্যান্ট, ঘড়ি, জুয়েলারি, জুতা (footwear) ও ট্রিমার। স্ট্যাক: Firebase/Firestore + vanilla HTML/CSS/JS + Vercel serverless functions (`api/`)। সাইট Vercel-এ ডিপ্লয় হয়।

## ফাইল স্ট্রাকচার
```
/
├── templates/index.html   হোমপেজ টেমপ্লেট (/api/home-page দিয়ে সার্ভার-রেন্ডার হয়)
├── shop.html              সব প্রোডাক্ট, সার্চ, ক্যাটাগরি ফিল্টার, সর্ট
├── product.html           প্রোডাক্ট ডিটেইল টেমপ্লেট (/api/product দিয়ে SEO মেটা বসে)
├── cart.html, checkout.html, track-order.html, contact.html
├── login.html, dashboard.html, hero-settings.html, image-upload.html   (অ্যাডমিন)
├── firebase-config.js     Firebase public config + CATEGORIES তালিকা
├── products.js, cart.js, mobile-menu.js, hero-peek-slider.js/.css, style.css
├── firestore.rules        Firestore security rules (Console-এ পাবলিশ করতে হয়)
├── vercel.json            rewrites (/category/:id, /product/:id, /sitemap.xml …)
└── api/
    ├── home-page.js, shop-page.js, category.js, product.js   SEO সার্ভার-রেন্ডার
    ├── sitemap.js          অটো-জেনারেট sitemap.xml
    ├── create-order.js, track-order.js   সার্ভার-সাইড অর্ডার
    ├── upload-image.js, image.js         ছবি আপলোড/প্রক্সি
    ├── ai.js, ai-image.js                অ্যাডমিন-অনলি AI টুল
    └── mcp.js              অথেনটিকেটেড MCP endpoint
```

## ১. Firebase প্রজেক্ট
1. console.firebase.google.com → নতুন প্রজেক্ট
2. প্রজেক্টে একটা Web App যোগ করুন → config অবজেক্টটা কপি করুন
3. রুটের `firebase-config.js`-এ `firebaseConfig`-এর ভেতরে বসান (এগুলো public config; গোপন key নয়)

## ২. Firestore ও Rules
Firestore Database → Create database → Production mode।

**গুরুত্বপূর্ণ:** পুরোনো permissive rules (`allow read, write: if true`) ব্যবহার করবেন না। এই রেপোর `firestore.rules` ফাইলটি Firebase Console → Firestore Database → Rules-এ পাবলিশ করুন (রেপোতে পুশ করলে অটো পাবলিশ হয় না)। এতে:
- Products ও Slides সবাই দেখতে পারবে; শুধু নির্দিষ্ট Admin UID লিখতে পারবে।
- Homepage settings public read, admin-only write।
- Orders public read/write বন্ধ; checkout `/api/create-order` ব্যবহার করে, যেখানে server-side product price যাচাই করে order তৈরি হয়। Admin সেগুলো দেখতে/পরিবর্তন করতে পারবে।
- Contact messages validated create; শুধু Admin পড়তে/পরিবর্তন করতে পারবে।
- অন্য সব collection ডিফল্টভাবে deny।

Admin UID Rules-এ ও `api/ai.js`, `api/ai-image.js`-এ নির্দিষ্ট আছে। অন্য Firebase project-এ deploy করলে সবগুলোতে নিজের Admin UID বসাতে হবে।

Checkout browser-এর পাঠানো price বিশ্বাস করে না; `/api/create-order` Firestore-এর বর্তমান price দিয়ে total হিসাব করে। Order tracking ইনভয়েস নম্বর + মোবাইল নম্বর যাচাই করে `/api/track-order` ব্যবহার করে।

## ৩. Authentication (অ্যাডমিন লগইন)
1. Authentication → Sign-in method → **Email/Password** চালু করুন
2. Authentication → Users → একটা ইউজার বানান (নিজের ইমেইল + শক্ত পাসওয়ার্ড)
3. `/login.html` থেকে লগইন করে `/dashboard.html`-এ প্রোডাক্ট/অর্ডার ম্যানেজ করুন

পাসওয়ার্ড কোডে লেখা নেই — আসল Firebase Authentication ব্যবহার হয়।

## ৪. Vercel Environment Variables
Vercel → Project → Settings → Environment Variables, তারপর নতুন deployment:
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` — সার্ভার-সাইড API-গুলোর জন্য (সাইটম্যাপ, প্রোডাক্ট SEO, অর্ডার, AI, MCP)
- `IMGBB_API_KEY` — প্রোডাক্ট ছবি আপলোড (api.imgbb.com থেকে ফ্রি key); এটা ক্লায়েন্ট ফাইলে রাখবেন না
- `HF_TOKEN` — Hugging Face টোকেন (`api/ai.js`, `api/ai-image.js`); প্রয়োজনীয় পারমিশন: Inference Providers
- `MCP_ACCESS_TOKEN` — দীর্ঘ random secret (নিচে ১৭ নম্বর সেকশন দেখুন)

Firebase service-account private key কখনো GitHub-এ commit করবেন না।

## ৫. AI টুল (অ্যাডমিন-অনলি)
`/api/ai` (description, chat, translate, review, search) ও `/api/ai-image` (background remove, upscale, generate) — দুটোর জন্যই `Authorization: Bearer <Firebase ID token>` লাগে এবং শুধু Admin UID গ্রহণযোগ্য। এগুলো Hugging Face ক্রেডিট খরচ করে, তাই পাবলিক করবেন না।

## ৬. প্রথমবার চালু করার সময়
1. `/login.html` এ লগইন করুন
2. প্রোডাক্ট যোগ করুন (ছবি imgbb-তে আপলোড হবে), দাম ও বিবরণ বসান
3. সাইটম্যাপ Google Search Console-এ `https://<আপনার-ডোমেইন>/sitemap.xml` দিয়ে জমা দিন

## যা যোগ করা যায় পরে
- হোমপেজ স্লাইডারের জন্য কাস্টম স্লাইড — Firestore-এ `slides` কালেকশনে ডকুমেন্ট বানালেই (`image`, `eyebrow`, `title`, `order` ফিল্ড)
- bKash/Nagad-এর মতো অনলাইন পেমেন্ট — এখন শুধু COD আছে
- Return Policy ও Shipping Policy পেজ (ফুটারের লিংক এখনও `#`) — আপনার আসল নীতি দরকার
- কাস্টম ডোমেইন (এখন `strdustshop.vercel.app`)

## ৭. ChatGPT MCP Connector (Firestore Admin)

এই repository-তে authenticated MCP endpoint আছে: `POST https://YOUR-DOMAIN/api/mcp`। এটি Streamable HTTP-এর stateless JSON-RPC interface ব্যবহার করে।

### Available MCP tools
- `products_list` — catalogue থেকে সর্বোচ্চ ৫০টি product দেখুন
- `product_get` — ID দিয়ে product দেখুন
- `product_create` — নতুন product তৈরি করুন
- `product_update` — product-এর অনুমোদিত field update করুন
- `orders_summary` — order count ও status অনুযায়ী aggregate sales; customer ব্যক্তিগত তথ্য ফেরত দেয় না

MCP endpoint-এ প্রতিটি request-এ `Authorization: Bearer <MCP_ACCESS_TOKEN>` আবশ্যক। `MCP_ACCESS_TOKEN` কমপক্ষে 32 bytes-এর random secret হওয়া উচিত; কাউকে বা chat prompt-এ দেবেন না। Product write operation allowlisted field-এ সীমাবদ্ধ; delete tool নেই।

### ChatGPT-তে সংযোগ
ChatGPT-এর web app-এ Plugins / Apps থেকে custom MCP server যোগ করার সুবিধা থাকলে server URL দিন: `https://YOUR-DOMAIN/api/mcp` এবং Bearer token authentication configure করুন। Custom MCP connection সমর্থন plan অনুযায়ী ভিন্ন হয়, তাই OpenAI-এর বর্তমান Help Center দেখে নিন।

প্রথমে Vercel deployment এবং authenticated MCP handshake পরীক্ষা করুন। Firebase Rules, Vercel variables ও live data operation আলাদাভাবে verify না করা পর্যন্ত production connection সম্পূর্ণ হয়েছে বলে ধরে নেবেন না।
