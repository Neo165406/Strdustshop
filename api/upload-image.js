const admin = require("firebase-admin");
const sharp = require("sharp");

const ADMIN_UIDS = ["7SCAqsPiImVxSo65ZxBXT9Er8HA3", "z8o3VpeObWhV8QQyHDoViPZLyRB2", "8iHjt6ua7ifhsebKcJXyNSolRc42"];
const MAX_INPUT_BYTES = 7 * 1024 * 1024;

function normalizePrivateKey(value) {
  return String(value || "").replace(/\\n/g, "\n").trim();
}

function getAuth() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) throw new Error("Firebase Admin environment variables are not configured");
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey: normalizePrivateKey(privateKey) }) });
  }
  return admin.auth();
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const authorization = String(req.headers.authorization || "");
    if (!authorization.startsWith("Bearer ")) return res.status(401).json({ error: "Sign-in required" });
    const decoded = await getAuth().verifyIdToken(authorization.slice(7));
    if (!ADMIN_UIDS.includes(decoded.uid)) return res.status(403).json({ error: "Admin access required" });

    const key = process.env.IMGBB_API_KEY;
    if (!key) return res.status(503).json({ error: "Image hosting is not configured. Add IMGBB_API_KEY to Vercel." });

    const raw = req.body && req.body.image;
    if (typeof raw !== "string" || !raw.startsWith("data:image/") || !raw.includes(";base64,")) {
      return res.status(400).json({ error: "A base64 image is required" });
    }
    const base64 = raw.slice(raw.indexOf(",") + 1);
    if (base64.length > Math.ceil(MAX_INPUT_BYTES * 4 / 3)) return res.status(413).json({ error: "Image exceeds 7 MB" });
    const input = Buffer.from(base64, "base64");
    if (!input.length || input.length > MAX_INPUT_BYTES) return res.status(413).json({ error: "Image exceeds 7 MB" });

    const webp = await sharp(input, { limitInputPixels: 40000000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80, effort: 4 })
      .toBuffer();

    const form = new FormData();
    form.append("image", webp.toString("base64"));
    form.append("name", "strdust-" + Date.now());
    const upstream = await fetch("https://api.imgbb.com/1/upload?key=" + encodeURIComponent(key), {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20000)
    });
    const result = await upstream.json().catch(() => null);
    if (!upstream.ok || !result || !result.success || !result.data || !result.data.url) {
      console.error("Image host upload failed", result && result.error && result.error.message);
      return res.status(502).json({ error: "Image hosting upload failed" });
    }
    return res.status(200).json({
      url: result.data.url,
      displayUrl: result.data.display_url || result.data.url,
      format: "webp",
      width: result.data.width || null,
      height: result.data.height || null,
      size: webp.length
    });
  } catch (error) {
    console.error("Image upload error:", error.message);
    const status = /Firebase|environment variables/.test(error.message) ? 503 : 500;
    return res.status(status).json({ error: status === 503 ? error.message : "Image upload failed" });
  }
};

module.exports.config = { api: { bodyParser: { sizeLimit: "8mb" } } };
