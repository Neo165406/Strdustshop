// api/ai.js  —  Vercel serverless function (Node 18+)
// Hugging Face diye store er AI kaj: description, chat, translate, review, search
//
// Access:
//   chat, search                      -> public (rate limited)
//   description, translate, review    -> admin only (Authorization: Bearer <Firebase ID token of admin>)
//
// Vercel Environment Variables:
//   FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY  (already set for api/upload-image.js)
//   HF_TOKEN         (required)  huggingface.co/settings/tokens theke "Make calls to Inference Providers" permission soho token
//   HF_CHAT_MODEL    (optional)  default: Qwen/Qwen2.5-72B-Instruct
//   HF_EMBED_MODEL   (optional)  default: BAAI/bge-m3
//   STORE_INFO       (optional)  chatbot er jonno store er info (delivery, return, payment, contact)
//   ALLOWED_ORIGIN   (optional)  jemon https://yourstore.vercel.app  (default: *)

const admin = require('firebase-admin');

const ADMIN_UID = '7SCAqsPiImVxSo65ZxBXT9Er8HA3';
const ADMIN_TASKS = new Set(['description', 'translate', 'review', 'manager_chat']);

const HF_TOKEN = process.env.HF_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-3.8-flash';
const CHAT_MODEL = process.env.HF_CHAT_MODEL || 'Qwen/Qwen2.5-72B-Instruct';
const EMBED_MODEL = process.env.HF_EMBED_MODEL || 'BAAI/bge-m3';
const STORE_INFO = process.env.STORE_INFO || '';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

const CHAT_URL = 'https://router.huggingface.co/v1/chat/completions';
const EMBED_URL = `https://router.huggingface.co/hf-inference/models/${EMBED_MODEL}/pipeline/feature-extraction`;

// ---------- simple in-memory rate limit (best effort, per IP) ----------
const hits = new Map();
const LIMIT = 30; // requests
const WINDOW_MS = 60 * 1000;

function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > LIMIT;
}

// ---------- helpers ----------
class ApiError extends Error {
  constructor(code, status, message) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

function getAuth() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) {
    throw new ApiError('FIREBASE_NOT_CONFIGURED', 503, 'Firebase Admin environment variables are not configured');
  }
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey: String(privateKey).replace(/\\n/g, '\n').trim() }),
    });
  }
  return admin.auth();
}

// Read-only, privacy-minimized store context for the AI Manager.
// Cache briefly per serverless instance to avoid repeated Firestore reads per chat turn.
let managerContextCache = null;
let managerContextCachedAt = 0;
async function getManagerStoreContext() {
  const now = Date.now();
  if (managerContextCache && now - managerContextCachedAt < 60_000) return managerContextCache;
  getAuth(); // initializes the existing Firebase Admin app using server-side credentials
  const db = admin.firestore();
  const [productsSnap, ordersSnap] = await Promise.all([
    db.collection('products').limit(300).get(),
    db.collection('orders').orderBy('createdAt', 'desc').limit(200).get(),
  ]);
  const categories = {};
  let availableStock = 0;
  let outOfStockProducts = 0;
  let lowStockProducts = 0;
  for (const doc of productsSnap.docs) {
    const p = doc.data() || {};
    const category = clip(p.category || 'Uncategorized', 60);
    categories[category] = (categories[category] || 0) + 1;
    const stock = Number(p.stock);
    if (Number.isFinite(stock)) {
      availableStock += Math.max(0, stock);
      if (stock <= 0) outOfStockProducts++;
      else if (stock <= 3) lowStockProducts++;
    }
  }
  const byStatus = {};
  let sampledOrderValue = 0;
  let deliveredOrderValue = 0;
  for (const doc of ordersSnap.docs) {
    const order = doc.data() || {};
    const status = clip(order.status || 'unknown', 40);
    byStatus[status] = (byStatus[status] || 0) + 1;
    const total = Number(order.total);
    if (Number.isFinite(total) && total > 0) {
      sampledOrderValue += total;
      if (status.toLowerCase() === 'delivered') deliveredOrderValue += total;
    }
  }
  const snapshot = {
    generatedAt: new Date(now).toISOString(),
    scope: 'Read-only snapshot: up to 300 products and the latest 200 orders. Order totals are sample totals, not lifetime totals.',
    products: {
      sampledCount: productsSnap.size,
      mayBeTruncated: productsSnap.size === 300,
      byCategory: categories,
      availableStockUnits: availableStock,
      lowStockProducts,
      outOfStockProducts,
    },
    orders: {
      sampledCount: ordersSnap.size,
      mayBeTruncated: ordersSnap.size === 200,
      byStatus,
      sampledOrderValueBDT: Math.round(sampledOrderValue * 100) / 100,
      sampledDeliveredOrderValueBDT: Math.round(deliveredOrderValue * 100) / 100,
    },
    privacy: 'Customer names, phone numbers, addresses, notes, and payment details are excluded.',
  };
  managerContextCache = snapshot;
  managerContextCachedAt = now;
  return snapshot;
}

async function requireAdmin(req) {
  const authorization = String(req.headers.authorization || '');
  if (!authorization.startsWith('Bearer ')) throw new ApiError('SIGN_IN_REQUIRED', 401, 'Sign-in required');
  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(authorization.slice(7));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('INVALID_TOKEN', 401, e.code || e.message);
  }
  const allowedAdminUids = new Set([ADMIN_UID, 'z8o3VpeObWhV8QQyHDoViPZLyRB2', '8iHjt6ua7ifhsebKcJXyNSolRc42']);
  if (!allowedAdminUids.has(decoded.uid)) throw new ApiError('ADMIN_REQUIRED', 403, 'Admin access required');
}

async function hfFetch(url, body) {
  if (!HF_TOKEN) throw new ApiError('MISSING_HF_TOKEN', 500, 'HF_TOKEN environment variable is not set');
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${HF_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new ApiError('HF_NETWORK_ERROR', 502, e.message);
  }
  const text = await res.text();
  if (!res.ok) {
    // exact HF error ta pass kora hocche, jate debug kora jay
    throw new ApiError('HF_API_ERROR', res.status, text.slice(0, 500));
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError('HF_BAD_JSON', 502, text.slice(0, 300));
  }
}

async function chat(messages, { max_tokens = 600, temperature = 0.6 } = {}) {
  const data = await hfFetch(CHAT_URL, { model: CHAT_MODEL, messages, max_tokens, temperature });
  const out = data && data.choices && data.choices[0] && data.choices[0].message;
  if (!out || !out.content) throw new ApiError('HF_EMPTY_REPLY', 502, JSON.stringify(data).slice(0, 300));
  return out.content.trim();
}

async function embed(texts) {
  const data = await hfFetch(EMBED_URL, { inputs: texts });
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new ApiError('HF_BAD_EMBEDDING', 502, JSON.stringify(data).slice(0, 300));
  }
  return data;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}


async function geminiChat(system, messages) {
  if (!GEMINI_API_KEY) throw new ApiError('MISSING_GEMINI_API_KEY', 503, 'GEMINI_API_KEY is not configured');
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  let response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_CHAT_MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { maxOutputTokens: 900 },
      }),
      signal: AbortSignal.timeout(25000),
    });
  } catch (error) {
    throw new ApiError('GEMINI_NETWORK_ERROR', 502, 'Gemini request failed or timed out');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload.error && payload.error.message ? payload.error.message : 'Gemini API request failed';
    throw new ApiError('GEMINI_API_ERROR', response.status, clip(message, 240));
  }
  const reply = (payload.candidates?.[0]?.content?.parts || []).map((part) => part.text || '').join('').trim();
  if (!reply) throw new ApiError('GEMINI_EMPTY_REPLY', 502, 'Gemini returned no text response');
  return reply;
}

// ---------- tasks ----------
const tasks = {
  // { task:'description', name, features, language:'bn'|'en', tone }
  async description(b) {
    const name = clip(b.name, 150);
    const features = clip(b.features, 1500);
    if (!name) throw new ApiError('MISSING_FIELD', 400, '"name" is required');
    const lang = b.language === 'bn' ? 'Bengali (Bangla script)' : 'English';
    const tone = clip(b.tone || 'premium but simple', 60);
    const reply = await chat(
      [
        {
          role: 'system',
          content:
            'You write e-commerce product descriptions. Use only the facts given. Never invent materials, sizes, prices or certifications. Output only the description text.',
        },
        {
          role: 'user',
          content: `Product: ${name}\nFeatures: ${features}\nLanguage: ${lang}\nTone: ${tone}\nWrite a short intro (2-3 sentences) then 4-5 bullet points.`,
        },
      ],
      { max_tokens: 500 }
    );
    return { description: reply };
  },

  // { task:'chat', messages:[{role:'user'|'assistant', content}] }
  async chat(b) {
    const msgs = Array.isArray(b.messages) ? b.messages.slice(-10) : [];
    if (!msgs.length) throw new ApiError('MISSING_FIELD', 400, '"messages" array is required');
    const clean = msgs
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => ({ role: m.role, content: clip(m.content, 800) }));
    const system =
      'You are a friendly customer support assistant for an online store. Reply in the same language as the customer (Bangla or English), short and clear. ' +
      'Answer only from the store info below. If the answer is not there, say you are not sure and ask them to contact the store directly. Never make up prices, stock or policies.\n\nSTORE INFO:\n' +
      (STORE_INFO || '(not provided)');
    const reply = await chat([{ role: 'system', content: system }, ...clean], { max_tokens: 400, temperature: 0.4 });
    return { reply };
  },

  // { task:'translate', text, from:'bn', to:'en' }
  async translate(b) {
    const text = clip(b.text, 3000);
    if (!text) throw new ApiError('MISSING_FIELD', 400, '"text" is required');
    const names = { bn: 'Bengali', en: 'English' };
    const from = names[b.from] || 'Bengali';
    const to = names[b.to] || 'English';
    const reply = await chat(
      [
        {
          role: 'system',
          content: 'You are a professional e-commerce translator. Keep product names, sizes, numbers and brand names unchanged. Output only the translation.',
        },
        { role: 'user', content: `Translate from ${from} to ${to}:\n\n${text}` },
      ],
      { max_tokens: 900, temperature: 0.2 }
    );
    return { translation: reply };
  },

  // { task:'review', reviews:['...','...'] }
  async review(b) {
    const reviews = (Array.isArray(b.reviews) ? b.reviews : []).slice(0, 30).map((r) => clip(r, 400));
    if (!reviews.length) throw new ApiError('MISSING_FIELD', 400, '"reviews" array is required');
    const numbered = reviews.map((r, i) => `${i + 1}. ${r}`).join('\n');
    const raw = await chat(
      [
        {
          role: 'system',
          content:
            'You classify customer reviews (Bangla or English). Respond with ONLY valid JSON: {"results":[{"index":1,"sentiment":"positive|negative|neutral"}],"summary":"one short sentence about common praise and complaints"}',
        },
        { role: 'user', content: numbered },
      ],
      { max_tokens: 900, temperature: 0 }
    );
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new ApiError('MODEL_BAD_JSON', 502, raw.slice(0, 300));
    try {
      return JSON.parse(m[0]);
    } catch {
      throw new ApiError('MODEL_BAD_JSON', 502, raw.slice(0, 300));
    }
  },

  // { task:'search', query, products:[{id, text}] }   (max 100 product)
  async search(b) {
    const query = clip(b.query, 200);
    const products = (Array.isArray(b.products) ? b.products : []).slice(0, 100);
    if (!query) throw new ApiError('MISSING_FIELD', 400, '"query" is required');
    if (!products.length) throw new ApiError('MISSING_FIELD', 400, '"products" array is required');
    const vectors = await embed([query, ...products.map((p) => clip(p.text, 400))]);
    const q = vectors[0];
    const ranked = products
      .map((p, i) => ({ id: p.id, score: cosine(q, vectors[i + 1]) }))
      .sort((a, c) => c.score - a.score)
      .slice(0, 10);
    return { results: ranked };
  },

  // Admin-only planning assistant. It cannot execute tools or publish content.
  async manager_chat(b) {
    const msgs = Array.isArray(b.messages) ? b.messages.slice(-12) : [];
    if (!msgs.length) throw new ApiError("MISSING_FIELD", 400, "\"messages\" array is required");
    const clean = msgs
      .filter((m) => m && (m.role === "user" || m.role === "assistant"))
      .map((m) => ({ role: m.role, content: clip(m.content, 1800) }))
      .filter((m) => m.content.trim());
    if (!clean.length) throw new ApiError("MISSING_FIELD", 400, "A message is required");
    let storeContext = null;
    try {
      storeContext = await getManagerStoreContext();
    } catch (error) {
      console.error('[api/ai] Manager store snapshot unavailable:', error.code || error.message);
    }
    const system = "You are StardustShop AI Manager, an e-commerce operations and marketing planning assistant. Reply in the same language as the user (Bangla script or English). Help with sales analysis, product/catalogue planning, order workflow, SEO, customer support drafts, and Instagram content/Reel scripts. Be concise and precise. Do not claim you accessed live store data unless it is included in the conversation. Do not invent sales, stock, orders, prices, customer details, or analytics. Never request passwords, API keys, access tokens, or private customer information. IMPORTANT: this chat is advisory only. You cannot execute store changes, change prices, update/cancel orders, publish Instagram content, reply to customers, or trigger external actions. When a user requests an action, prepare a clearly labeled proposal/draft and state that it requires a separate explicit approval and a connected action workflow. Preserve existing product prices unless the user explicitly provides a new price. Store context: StardustShop, a Bangladesh e-commerce store with a dark minimalist luxury brand direction.\\n\\nLIVE STORE SNAPSHOT (read-only; use exact scope labels and never present sampled order totals as lifetime revenue): " + JSON.stringify(storeContext || { unavailable: true, message: "Live Firestore summary could not be loaded for this request." }); Reply in the same language as the user (Bangla script or English). Help with sales analysis, product/catalogue planning, order workflow, SEO, customer support drafts, and Instagram content/Reel scripts. Be concise and precise. Do not claim you accessed live store data unless it is included in the conversation. Do not invent sales, stock, orders, prices, customer details, or analytics. Never request passwords, API keys, access tokens, or private customer information. IMPORTANT: this chat is advisory only. You cannot execute store changes, change prices, update/cancel orders, publish Instagram content, reply to customers, or trigger external actions. When a user requests an action, prepare a clearly labeled proposal/draft and state that it requires a separate explicit approval and a connected action workflow. Preserve existing product prices unless the user explicitly provides a new price. Store context: StardustShop, a Bangladesh e-commerce store with a dark minimalist luxury brand direction."; 
    if (GEMINI_API_KEY) {
      try {
        const reply = await geminiChat(system, clean);
        return { reply, mode: "advisory_only", provider: "gemini", model: GEMINI_CHAT_MODEL };
      } catch (error) {
        console.error('[api/ai] Gemini provider unavailable:', error.code || 'ERROR');
        if (!HF_TOKEN) throw error;
      }
    }
    const reply = await chat([{ role: "system", content: system }, ...clean], { max_tokens: 700, temperature: 0.35 });
    return { reply, mode: "advisory_only", provider: "huggingface_fallback", model: CHAT_MODEL };
  },
};

// ---------- handler ----------
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD_NOT_ALLOWED', message: 'Use POST' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'RATE_LIMITED', message: `More than ${LIMIT} requests per minute` });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const fn = tasks[body.task];
    if (!fn) {
      return res.status(400).json({ error: 'UNKNOWN_TASK', message: `task must be one of: ${Object.keys(tasks).join(', ')}` });
    }
    if (ADMIN_TASKS.has(body.task)) await requireAdmin(req);
    const result = await fn(body);
    return res.status(200).json(result);
  } catch (e) {
    const status = e.status || 500;
    console.error('[api/ai]', e.code || 'ERROR', status, e.message);
    return res.status(status).json({ error: e.code || 'SERVER_ERROR', status, message: e.message });
  }
};
