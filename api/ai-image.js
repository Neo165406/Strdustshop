// api/ai-image.js — admin-only product image tools using Gemini and Sharp.
// Tasks: remove-bg (Gemini image editing), upscale (Sharp Lanczos), generate (Gemini image generation).
// Server-side environment: GEMINI_API_KEY, optional GEMINI_IMAGE_MODEL, Firebase Admin vars.

const admin = require("firebase-admin");
const sharp = require("sharp");
const ADMIN_UID = "7SCAqsPiImVxSo65ZxBXT9Er8HA3";
const MAX_INPUT_BYTES = 7 * 1024 * 1024;
const MAX_SIDE = 3200;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image";

class ApiError extends Error {
  constructor(code, status, message) { super(message); this.code = code; this.status = status; }
}
function normalizePrivateKey(value) { return String(value || "").replace(/\\\\n/g, "\\n").trim(); }
function getAuth() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) throw new ApiError("FIREBASE_NOT_CONFIGURED", 503, "Firebase Admin environment variables are not configured");
  if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey: normalizePrivateKey(privateKey) }) });
  return admin.auth();
}
function readImage(body) {
  const raw = body && body.image;
  const match = typeof raw === "string" && raw.match(/^data:(image\\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new ApiError("BAD_IMAGE", 400, "A PNG, JPEG or WebP base64 data URL is required");
  const buf = Buffer.from(match[2], "base64");
  if (!buf.length || buf.length > MAX_INPUT_BYTES) throw new ApiError("IMAGE_TOO_LARGE", 413, "Image must be smaller than 7 MB");
  return { buffer: buf, mimeType: match[1] };
}
function result(buf, format, info) {
  return { dataUrl: "data:image/" + format + ";base64," + buf.toString("base64"), format, width: info.width, height: info.height, size: buf.length };
}
function parseColor(value) {
  if (value == null || value === "" || value === "transparent") return null;
  const v = String(value).trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(v)) throw new ApiError("BAD_COLOR", 400, '"background" must be a hex colour or "transparent"');
  return v;
}
async function geminiImage(prompt, image) {
  if (!GEMINI_API_KEY) throw new ApiError("MISSING_GEMINI_API_KEY", 503, "GEMINI_API_KEY is not configured in Vercel");
  const parts = [{ text: prompt }];
  if (image) parts.push({ inlineData: { mimeType: image.mimeType, data: image.buffer.toString("base64") } });
  let response;
  try {
    response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(GEMINI_IMAGE_MODEL) + ":generateContent", {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: {
        responseModalities: ["IMAGE"], imageConfig: { imageSize: "1K", ...(prompt.includes("transparent background") ? { background: "TRANSPARENT" } : {}) }
      } }),
      signal: AbortSignal.timeout(55000),
    });
  } catch (error) {
    const cause = error && (error.cause?.code || error.code || error.name) || "fetch_failed";
    throw new ApiError("GEMINI_IMAGE_NETWORK_ERROR", 502, "Gemini image request failed (" + String(cause).slice(0, 80) + ")");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError("GEMINI_IMAGE_API_ERROR", response.status, String(payload.error?.message || "Gemini image request failed").slice(0, 300));
  const part = (payload.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
  if (!part) throw new ApiError("GEMINI_NO_IMAGE", 502, "Gemini returned no image. Check image model access and quota.");
  return { buffer: Buffer.from(part.inlineData.data, "base64"), mimeType: part.inlineData.mimeType || "image/png" };
}

const tasks = {
  async "remove-bg"(body) {
    const color = parseColor(body.background);
    const input = readImage(body);
    const edited = await geminiImage(
      color ? "Edit this product photo: remove the existing background completely and isolate the exact product, preserving its shape, details, colour and texture. Place it on a perfectly uniform " + color + " background. Do not add props, text, shadows or alter the product." : "Edit this product photo: precisely remove the entire background and return only the exact product as a clean isolated cutout on a fully transparent background. Preserve product geometry, details, colour and texture. Do not add props, text or shadows.",
      input
    );
    const pipeline = sharp(edited.buffer, { limitInputPixels: 40000000 }).rotate();
    const out = await pipeline.webp({ quality: 90, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
    return result(out.data, "webp", out.info);
  },
  async upscale(body) {
    const input = readImage(body).buffer;
    const scale = body.scale === 3 ? 3 : 2;
    const meta = await sharp(input, { limitInputPixels: 40000000 }).rotate().toBuffer({ resolveWithObject: true });
    const w = meta.info.width, h = meta.info.height;
    const factor = Math.min(scale, MAX_SIDE / Math.max(w, h));
    if (factor <= 1.01) throw new ApiError("ALREADY_LARGE", 400, "Image is already " + w + "x" + h + " (limit " + MAX_SIDE + "px on the long side)");
    const out = await sharp(meta.data).resize({ width: Math.round(w * factor), height: Math.round(h * factor), kernel: "lanczos3" }).sharpen({ sigma: 0.6 }).webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    return result(out.data, "webp", out.info);
  },
  async generate(body) {
    const prompt = String(body.prompt || "").trim().slice(0, 700);
    if (!prompt) throw new ApiError("MISSING_FIELD", 400, '"prompt" is required');
    const generated = await geminiImage("Create a high-quality commercial product photograph based on this prompt. Keep the product as the main subject, use realistic materials and studio lighting, avoid text, watermark and brand logos unless explicitly requested. Prompt: " + prompt);
    const out = await sharp(generated.buffer, { limitInputPixels: 40000000 }).webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    return result(out.data, "webp", out.info);
  },
};

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "METHOD_NOT_ALLOWED", message: "Use POST" }); }
  try {
    const authorization = String(req.headers.authorization || "");
    if (!authorization.startsWith("Bearer ")) throw new ApiError("SIGN_IN_REQUIRED", 401, "Sign-in required");
    let decoded;
    try { decoded = await getAuth().verifyIdToken(authorization.slice(7)); }
    catch (e) { if (e instanceof ApiError) throw e; throw new ApiError("INVALID_TOKEN", 401, e.code || e.message); }
    if (decoded.uid !== ADMIN_UID) throw new ApiError("ADMIN_REQUIRED", 403, "Admin access required");
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const fn = tasks[body.task];
    if (!fn) return res.status(400).json({ error: "UNKNOWN_TASK", message: "task must be one of: " + Object.keys(tasks).join(", ") });
    return res.status(200).json(await fn(body));
  } catch (e) {
    const status = e.status || 500;
    console.error("[api/ai-image]", e.code || "ERROR", status, e.message);
    return res.status(status).json({ error: e.code || "SERVER_ERROR", status, message: e.message });
  }
};
module.exports.config = { maxDuration: 60, api: { bodyParser: { sizeLimit: "8mb" } } };
