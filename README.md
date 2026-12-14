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

## ৪. ImgBB image upload security
1. Vercel Project → Settings → Environment Variables-এ `IMGBB_API_KEY` যোগ করুন।
2. `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`-ও server environment-এ configure থাকতে হবে।
3. Browser code-এ ImgBB key রাখবেন না। Admin image upload `/api/upload-image` endpoint দিয়ে Firebase ID token যাচাই করে হয়।
4. আগে browser-এ ব্যবহৃত ImgBB key প্রকাশিত হয়ে থাকলে ImgBB dashboard থেকে key rotate করে নতুন key শুধু Vercel environment variable-এ দিন।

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
