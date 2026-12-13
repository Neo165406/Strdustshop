# StrDust — সেটআপ গাইড

৬টা ক্যাটাগরি (টি-শার্ট, গ্যাজেট, পারফিউম, প্যান্ট, ঘড়ি, জুয়েলারি) নিয়ে একটা মাল্টি-ক্যাটাগরি স্টোর। স্ট্যাক Velmora-র মতোই — Firebase/Firestore + vanilla HTML/CSS/JS, Netlify-তে ডিপ্লয়যোগ্য।

## ১. Firebase প্রজেক্ট বানান
1. console.firebase.google.com → নতুন প্রজেক্ট (যেমন "strdust")
2. প্রজেক্টের ভেতরে একটা Web App যোগ করুন → যে config অবজেক্ট দেবে সেটা কপি করুন
3. `firebase-config.js` ফাইলে `firebaseConfig` এর ভেতরে সেই ভ্যালুগুলো বসান

## ২. Firestore চালু করুন
Firestore Database → Create database → Production mode-এ শুরু করুন।

**গুরুত্বপূর্ণ:** পুরোনো permissive rules (`allow read, write: if true`) ব্যবহার করবেন না। এই repository-র `firestore.rules` ফাইলটি Firebase Console → Firestore Database → Rules-এ প্রকাশ করুন। এতে:
- Products ও Slides সবাই দেখতে পারবে; শুধু নির্দিষ্ট Admin UID লিখতে পারবে।
- Homepage settings public read, admin-only write।
- Orders public read/write বন্ধ; checkout `/api/create-order` ব্যবহার করে, যেখানে server-side product price যাচাই করে order তৈরি হয়। Admin সেগুলো দেখতে/পরিবর্তন করতে পারবে।
- Contact messages validated create; শুধু Admin পড়তে/পরিবর্তন করতে পারবে।
- অন্য সব collection ডিফল্টভাবে deny।

Admin UID Rules-এ নির্দিষ্ট করা আছে। অন্য Firebase project-এ deploy করলে ওই UID অবশ্যই নিজের Admin account-এর UID দিয়ে বদলাবেন।

Checkout এখন browser-এর পাঠানো price বিশ্বাস করে না; `/api/create-order` Firestore-এর বর্তমান product price নিয়ে total হিসাব করে। Order tracking invoice number + অর্ডারের mobile number যাচাই করে `/api/track-order` endpoint ব্যবহার করে। Endpoint-এর জন্য Vercel environment variables `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` configure থাকতে হবে (SEO serverless API-গুলোর মতোই)।
## ৩. Authentication চালু করুন (অ্যাডমিন লগইন)
1. Authentication → Sign-in method → **Email/Password** চালু করুন
2. Authentication → Users → একটা ইউজার বানান (আপনার ইমেইল + একটা শক্ত পাসওয়ার্ড)
3. সেটা দিয়েই `/admin/login.html` থেকে লগইন করবেন

Velmora-তে যেভাবে `admin` / `velmora2026` হার্ডকোড করা ছিল, এখানে সেটা নেই — আসল Firebase Authentication ব্যবহার হচ্ছে, তাই পাসওয়ার্ড কোডে কোথাও লেখা নেই।

## ৪. ImgBB image hosting (server-side)
1. ImgBB dashboard থেকে নতুন API key তৈরি করুন। আগের client-side key প্রকাশিত হয়ে থাকতে পারে, তাই সেটি revoke করুন।
2. Vercel → Project → Settings → Environment Variables-এ `IMGBB_API_KEY` যোগ করুন (Production, Preview ও Development environment প্রয়োজন অনুযায়ী)।
3. `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` এবং `FIREBASE_PRIVATE_KEY`-ও সেট থাকতে হবে।
4. Hero image upload এখন `/api/upload-image` দিয়ে যায়; Firebase ID token যাচাই করে নির্দিষ্ট Admin UID-কে অনুমতি দেয়। সর্বোচ্চ ফাইল সাইজ 2.5 MB। API key browser code-এ রাখা যাবে না।

## ৫. Netlify-তে ডিপ্লয়
পুরো `strdust` ফোল্ডারটা Netlify-তে drag-and-drop করুন, অথবা GitHub রিপোতে পুশ করে কানেক্ট করুন — Velmora যেভাবে করেছেন ঠিক সেভাবেই।

## ৬. প্রথমবার চালু করার সময়
1. `/admin/login.html` এ লগইন করুন
2. ওভারভিউ ট্যাবে **"🌱 ডেমো প্রোডাক্ট যোগ করুন"** চাপুন — ৬ ক্যাটাগরিতে ১২টা placeholder প্রোডাক্ট বসে যাবে যাতে সাইটটা খালি না দেখায়
3. প্রোডাক্ট ট্যাব থেকে একে একে Edit করে আসল ছবি (imgbb-তে আপলোড হবে), দাম আর বিবরণ বসান
4. ডেমো প্রোডাক্টগুলো না চাইলে Delete করে দিন

## ফাইল স্ট্রাকচার
```
strdust/
├── index.html            হোম — hero slider + constellation ক্যাটাগরি নেভ
├── shop.html              সব প্রোডাক্ট, ক্যাটাগরি ফিল্টার + সর্ট
├── product.html           প্রোডাক্ট ডিটেইল পেজ
├── cart.html              কার্ট
├── checkout.html          COD চেকআউট (Firestore-এ অর্ডার সেভ হয়, ইনভয়েস জেনারেট করে)
├── track-order.html       ইনভয়েস নাম্বার দিয়ে অর্ডার ট্র্যাক
├── admin/
│   ├── login.html          Firebase Auth লগইন
│   └── dashboard.html      প্রোডাক্ট CRUD + ছবি আপলোড + অর্ডার স্ট্যাটাস ম্যানেজমেন্ট
├── css/style.css           পুরো ডিজাইন সিস্টেম (aqua green / white / black)
└── js/
    ├── firebase-config.js  ← এখানে আপনার Firebase + imgbb key বসাতে হবে
    ├── cart.js              localStorage-ভিত্তিক কার্ট (পেজ পাল্টালেও থাকে)
    └── products.js          প্রোডাক্ট fetch/render, স্লাইডার, মোবাইল নেভ
```

## যা যোগ করা যায় পরে
- হোমপেজ স্লাইডারের জন্য কাস্টম স্লাইড — Firestore-এ `slides` কালেকশনে ডকুমেন্ট বানালেই (`image`, `eyebrow`, `title`, `order` ফিল্ড দিয়ে) ডিফল্ট স্লাইড বাদ দিয়ে সেগুলো দেখাবে
- bKash/Nagad-এর মতো অনলাইন পেমেন্ট — এখন শুধু COD আছে
- স্টক ০ হয়ে গেলে অটো "আউট অফ স্টক" — বেসিক স্ট্রাকচার আছে, চাইলে চেকআউটে স্টক ভ্যালিডেশন যোগ করা যায়


## ৭. ChatGPT MCP Connector (Firestore Admin)

এই repository-তে authenticated MCP endpoint আছে: `POST https://YOUR-DOMAIN/api/mcp`। এটি Streamable HTTP-এর stateless JSON-RPC interface ব্যবহার করে।

### Vercel Environment Variables
আগের Firebase Admin variables-এর পাশাপাশি একটি দীর্ঘ, random secret যোগ করুন:
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`
- `MCP_ACCESS_TOKEN` — কমপক্ষে 32 bytes-এর random secret; এটি কাউকে বা chat prompt-এ দেবেন না।

Vercel → Project → Settings → Environment Variables-এ variables যোগ করে নতুন deployment দিন। Firebase service-account private key কখনো GitHub-এ commit করবেন না।

### Available MCP tools
- `products_list` — catalogue থেকে সর্বোচ্চ ৫০টি product দেখুন
- `product_get` — ID দিয়ে product দেখুন
- `product_create` — নতুন product তৈরি করুন
- `product_update` — product-এর অনুমোদিত field update করুন
- `orders_summary` — order count ও status অনুযায়ী aggregate sales; customer ব্যক্তিগত তথ্য ফেরত দেয় না

MCP endpoint-এ প্রতিটি request-এ `Authorization: Bearer <MCP_ACCESS_TOKEN>` আবশ্যক। Product write operation allowlisted field-এ সীমাবদ্ধ; delete tool নেই।

### ChatGPT-তে সংযোগ
ChatGPT-এর web app-এ Plugins / Apps থেকে custom MCP server যোগ করার সুবিধা থাকলে server URL দিন: `https://YOUR-DOMAIN/api/mcp` এবং Bearer token authentication configure করুন। OpenAI-এর বর্তমান Help Center অনুযায়ী custom MCP server connection ChatGPT Business ও Enterprise/Edu workspace-এ সমর্থিত; Free account-এ এই custom connection option নাও থাকতে পারে। Mobile app থেকেও custom MCP connection setup সমর্থিত নয়।

প্রথমে Vercel deployment এবং authenticated MCP handshake পরীক্ষা করুন। Firebase Rules, Vercel variables ও live data operation আলাদাভাবে verify না করা পর্যন্ত production connection সম্পূর্ণ হয়েছে বলে ধরে নেবেন না।
