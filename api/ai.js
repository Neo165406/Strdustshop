// api/ai.js  —  Vercel serverless function (Node 18+)
// Admin-only Hugging Face helpers: description, chat, translate, review, search
//
// Request (POST, Authorization: Bearer <Firebase ID token of the admin>):
//   { task:'description', name, features, language:'bn'|'en', tone }
//   { task:'chat', messages:[{role:'user'|'assistant', content}] }
//   { task:'translate', text, from:'bn', to:'en' }
//   { task:'review', reviews:['...','...'] }
//   { task:'search', query, products:[{id, text}] }   (max 100 products)
//
// Vercel Environment Variables:
//   HF_TOKEN         (required)  huggingface.co/settings/tokens — needs "Make calls to Inference Providers"
//   HF_CHAT_MODEL    (optional)  default: Qwen/Qwen2.5-72B-Instruct
//   HF_EMBED_MODEL   (optional)  default: BAAI/bge-m3
//   STORE_INFO       (optional)  store info for the chat task (delivery, return, payment, contact)
//   FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY  (same ones the other APIs use)
//
// Security: this endpoint spends Hugging Face credits, so it is NOT public.
// Same-origin only (no CORS headers) and only the admin Firebase UID is accepted.

const admin = require('firebase-admin');

const ADMIN_UID = '7SCAqsPiImVxSo65ZxBXT9Er8HA3';

const HF_TOKEN = process.env.HF_TOKEN;
const CHAT_MODEL = process.env.HF_CHAT_MODEL || 'Qwen/Qwen2.5-72B-Instruct';
const EMBED_MODEL = process.env.HF_EMBED_MODEL || 'BAAI/bge-m3';
const STORE_INFO = process.env.STORE_INFO || '';

const CHAT_URL = 'https://router.huggingface.co/v1/chat/completions';
const EMBED_URL = `https://router.huggingface.co/hf-inference/models/${EMBED_MODEL}/pipeline/feature-extraction`;

// ---------- helpers ----------
class ApiError extends Error {
  constructor(code, status, message, detail) {
    super(message);
    this.code = code;
    this.status = status;
    this.detail = detail; // server-side log only, never sent to the client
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

async function requireAdmin(req) {
  const authorization = String(req.headers.authorization || '');
  if (!authorization.startsWith('Bearer ')) throw new ApiError('SIGN_IN_REQUIRED', 401, 'Sign-in required');
  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(authorization.slice(7));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('INVALID_TOKEN', 401, 'Invalid or expired sign-in token', e.code || e.message);
  }
  if (decoded.uid !== ADMIN_UID) throw new ApiError('ADMIN_REQUIRED', 403, 'Admin access required');
}

async function hfFetch(url, body) {
  if (!HF_TOKEN) throw new ApiError('MISSING_HF_TOKEN', 503, 'HF_TOKEN environment variable is not set');
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${HF_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(50000),
    });
  } catch (e) {
    throw new ApiError('HF_NETWORK_ERROR', 502, 'Could not reach the AI provider', e.message);
  }
  const text = await res.text();
  if (!res.ok) {
    // Full provider error goes to the Vercel logs; the client only gets the status.
    throw new ApiError('HF_API_ERROR', res.status >= 400 && res.status < 600 ? res.status : 502, `AI provider returned HTTP ${res.status}`, text.slice(0, 500));
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError('HF_BAD_JSON', 502, 'AI provider returned invalid JSON', text.slice(0, 300));
  }
}

async function chat(messages, { max_tokens = 600, temperature = 0.6 } = {}) {
  const data = await hfFetch(CHAT_URL, { model: CHAT_MODEL, messages, max_tokens, temperature });
  const out = data && data.choices && data.choices[0] && data.choices[0].message;
  if (!out || !out.content) throw new ApiError('HF_EMPTY_REPLY', 502, 'AI provider returned an empty reply', JSON.stringify(data).slice(0, 300));
  return out.content.trim();
}

async function embed(texts) {
  const data = await hfFetch(EMBED_URL, { inputs: texts });
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new ApiError('HF_BAD_EMBEDDING', 502, 'AI provider returned an invalid embedding', JSON.stringify(data).slice(0, 300));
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

// ---------- tasks ----------
const tasks = {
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
    if (!m) throw new ApiError('MODEL_BAD_JSON', 502, 'AI model returned invalid JSON', raw.slice(0, 300));
    try {
      return JSON.parse(m[0]);
    } catch {
      throw new ApiError('MODEL_BAD_JSON', 502, 'AI model returned invalid JSON', raw.slice(0, 300));
    }
  },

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
};

// ---------- handler ----------
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED', message: 'Use POST' });
  }

  try {
    await requireAdmin(req);
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const fn = Object.prototype.hasOwnProperty.call(tasks, body.task) ? tasks[body.task] : null;
    if (!fn) {
      return res.status(400).json({ error: 'UNKNOWN_TASK', message: `task must be one of: ${Object.keys(tasks).join(', ')}` });
    }
    return res.status(200).json(await fn(body));
  } catch (e) {
    const status = e.status || 500;
    console.error('[api/ai]', e.code || 'ERROR', status, e.message, e.detail || '');
    return res.status(status).json({ error: e.code || 'SERVER_ERROR', status, message: e.status ? e.message : 'Server error' });
  }
};

module.exports.config = { maxDuration: 60 };
