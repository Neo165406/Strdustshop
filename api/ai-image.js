// api/ai-image.js  —  Vercel serverless function (Node 18+)
// Admin-only product image tools:
//   task "remove-bg"  : Hugging Face segmentation model + sharp  -> transparent (or solid colour) background
//   task "upscale"    : sharp Lanczos resize (NOT AI upscaling) -> up to 3200px
//   task "generate"   : Hugging Face text-to-image model        -> new image from a prompt
//
// Request  (POST, Authorization: Bearer <Firebase ID token of admin>):
//   { task:"remove-bg", image:"data:image/...;base64,...", background:"#ffffff" (optional) }
//   { task:"upscale",   image:"data:image/...;base64,...", scale:2 (optional, 2 or 3) }
//   { task:"generate",  prompt:"white sneakers on marble table, studio light" }
// Response: { dataUrl, format, width, height, size }
//
// Vercel Environment Variables (existing Firebase ones are reused):
//   HF_TOKEN            (required for remove-bg and generate)
//   HF_BG_MODEL         (optional) default: briaai/RMBG-1.4
//   HF_IMAGE_MODEL      (optional) default: black-forest-labs/FLUX.1-schnell

const admin = require("firebase-admin");
const sharp = require("sharp");

const ADMIN_UID = "7SCAqsPiImVxSo65ZxBXT9Er8HA3";
const MAX_INPUT_BYTES = 7 * 1024 * 1024;
const MAX_SIDE = 3200;

const HF_TOKEN = process.env.HF_TOKEN;
const BG_MODEL = process.env.HF_BG_MODEL || "briaai/RMBG-1.4";
const IMAGE_MODEL = process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell";
const HF_BASE = "https://router.huggingface.co/hf-inference/models/";

class ApiError extends Error {
  constructor(code, status, message) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function normalizePrivateKey(value) {
  return String(value || "").replace(/\\n/g, "\n").trim();
}

function getAuth() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) {
    throw new ApiError("FIREBASE_NOT_CONFIGURED", 503, "Firebase Admin environment variables are not configured");
  }
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey: normalizePrivateKey(privateKey) }) });
  }
  return admin.auth();
}

function readImage(body) {
  const raw = body && body.image;
  if (typeof raw !== "string" || !raw.startsWith("data:image/") || !raw.includes(";base64,")) {
    throw new ApiError("BAD_IMAGE", 400, "A base64 image (data:image/...;base64,...) is required");
  }
  const base64 = raw.slice(raw.indexOf(",") + 1);
  if (base64.length > Math.ceil((MAX_INPUT_BYTES * 4) / 3)) throw new ApiError("IMAGE_TOO_LARGE", 413, "Image exceeds 7 MB");
  const buf = Buffer.from(base64, "base64");
  if (!buf.length || buf.length > MAX_INPUT_BYTES) throw new ApiError("IMAGE_TOO_LARGE", 413, "Image exceeds 7 MB");
  return buf;
}

async function hfPost(model, body, headers) {
  if (!HF_TOKEN) throw new ApiError("MISSING_HF_TOKEN", 503, "HF_TOKEN environment variable is not set");
  let res;
  try {
    res = await fetch(HF_BASE + model, {
      method: "POST",
      headers: { Authorization: "Bearer " + HF_TOKEN, ...headers },
      body,
      signal: AbortSignal.timeout(50000),
    });
  } catch (e) {
    throw new ApiError("HF_NETWORK_ERROR", 502, e.message);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    // exact HF error ta pass kora hocche
    throw new ApiError("HF_API_ERROR", res.status, text.slice(0, 500));
  }
  return res;
}

function result(buf, format, info) {
  return {
    dataUrl: "data:image/" + format + ";base64," + buf.toString("base64"),
    format,
    width: info.width,
    height: info.height,
    size: buf.length,
  };
}

function parseColor(value) {
  if (value == null || value === "" || value === "transparent") return null;
  const v = String(value).trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(v)) throw new ApiError("BAD_COLOR", 400, '"background" must be like #ffffff or "transparent"');
  return v;
}

const tasks = {
  async "remove-bg"(body) {
    const color = parseColor(body.background);
    const input = readImage(body);

    // 1600px er moddhe ana hocche (HF te chhoto file pathate)
    const base = await sharp(input, { limitInputPixels: 40000000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .removeAlpha()
      .toBuffer();
    const meta = await sharp(base).metadata();
    const w = meta.width;
    const h = meta.height;
    const jpeg = await sharp(base).jpeg({ quality: 90 }).toBuffer();

    const res = await hfPost(BG_MODEL, jpeg, { "Content-Type": "image/jpeg" });
    let data;
    try {
      data = await res.json();
    } catch (e) {
      throw new ApiError("HF_BAD_JSON", 502, "Segmentation model did not return JSON: " + e.message);
    }
    const first = Array.isArray(data) ? data.find((s) => s && typeof s.mask === "string") : null;
    if (!first) throw new ApiError("HF_NO_MASK", 502, "Model returned no mask: " + JSON.stringify(data).slice(0, 300));

    // mask (grayscale PNG) ke alpha channel hishebe lagano
    const alpha = await sharp(Buffer.from(first.mask, "base64"))
      .resize(w, h, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer();

    // sharp flatten ke joinChannel er age chalay, tai 2 step: age RGBA, tarpor flatten
    const rgba = await sharp(base).joinChannel(alpha, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer();
    let pipe = sharp(rgba);
    if (color) pipe = pipe.flatten({ background: color });
    const out = await pipe.webp({ quality: 88, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
    return result(out.data, "webp", out.info);
  },

  async upscale(body) {
    const input = readImage(body);
    const scale = body.scale === 3 ? 3 : 2;
    const meta = await sharp(input, { limitInputPixels: 40000000 }).rotate().toBuffer({ resolveWithObject: true });
    const w = meta.info.width;
    const h = meta.info.height;
    const factor = Math.min(scale, MAX_SIDE / Math.max(w, h));
    if (factor <= 1.01) {
      throw new ApiError("ALREADY_LARGE", 400, "Image is already " + w + "x" + h + " (limit " + MAX_SIDE + "px on the long side)");
    }
    const out = await sharp(meta.data)
      .resize({ width: Math.round(w * factor), height: Math.round(h * factor), kernel: "lanczos3" })
      .sharpen({ sigma: 0.6 })
      .webp({ quality: 90 })
      .toBuffer({ resolveWithObject: true });
    return result(out.data, "webp", out.info);
  },

  async generate(body) {
    const prompt = String(body.prompt || "").trim().slice(0, 400);
    if (!prompt) throw new ApiError("MISSING_FIELD", 400, '"prompt" is required');
    const res = await hfPost(IMAGE_MODEL, JSON.stringify({ inputs: prompt }), { "Content-Type": "application/json" });
    const type = res.headers.get("content-type") || "";
    if (!type.startsWith("image/")) {
      const text = await res.text().catch(() => "");
      throw new ApiError("HF_NOT_IMAGE", 502, "Model returned " + type + ": " + text.slice(0, 300));
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const out = await sharp(buf, { limitInputPixels: 40000000 }).webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
    return result(out.data, "webp", out.info);
  },
};

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED", message: "Use POST" });
  }

  try {
    const authorization = String(req.headers.authorization || "");
    if (!authorization.startsWith("Bearer ")) throw new ApiError("SIGN_IN_REQUIRED", 401, "Sign-in required");
    let decoded;
    try {
      decoded = await getAuth().verifyIdToken(authorization.slice(7));
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError("INVALID_TOKEN", 401, e.code || e.message);
    }
    if (decoded.uid !== ADMIN_UID) throw new ApiError("ADMIN_REQUIRED", 403, "Admin access required");

    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const fn = tasks[body.task];
    if (!fn) {
      return res.status(400).json({ error: "UNKNOWN_TASK", message: "task must be one of: " + Object.keys(tasks).join(", ") });
    }
    return res.status(200).json(await fn(body));
  } catch (e) {
    const status = e.status || 500;
    console.error("[api/ai-image]", e.code || "ERROR", status, e.message);
    return res.status(status).json({ error: e.code || "SERVER_ERROR", status, message: e.message });
  }
};

module.exports.config = { maxDuration: 60, api: { bodyParser: { sizeLimit: "8mb" } } };
