const admin = require("firebase-admin");

const ADMIN_UID = "7SCAqsPiImVxSo65ZxBXT9Er8HA3";
const MAX_IMAGE_BYTES = Math.floor(2.5 * 1024 * 1024);
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function getAdmin() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) throw new Error("Firebase Admin is not configured");
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, "\n")
      })
    });
  }
  return admin;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Authentication required" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (_) { return res.status(400).json({ error: "Invalid JSON" }); }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: "Invalid upload request" });
  }

  const mimeType = String(body.mimeType || "").toLowerCase();
  if (!ALLOWED_TYPES.has(mimeType)) return res.status(415).json({ error: "Use JPG, PNG or WebP" });
  const encoded = String(body.image || "");
  if (!encoded || encoded.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8) {
    return res.status(413).json({ error: "Image must be 2.5 MB or smaller" });
  }

  const image = Buffer.from(encoded, "base64");
  if (!image.length || image.length > MAX_IMAGE_BYTES || image.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
    return res.status(400).json({ error: "Invalid image data" });
  }

  try {
    const firebase = getAdmin();
    const decoded = await firebase.auth().verifyIdToken(token);
    if (decoded.uid !== ADMIN_UID) return res.status(403).json({ error: "Admin access required" });

    const key = process.env.IMGBB_API_KEY;
    if (!key) return res.status(503).json({ error: "Image hosting is not configured on the server" });

    const form = new FormData();
    form.append("image", new Blob([image], { type: mimeType }), "strdust-upload");
    const upstream = await fetch("https://api.imgbb.com/1/upload?key=" + encodeURIComponent(key), {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20000)
    });
    const result = await upstream.json();
    if (!upstream.ok || !result.success || !result.data || !result.data.url) {
      console.error("ImgBB upload failed:", result.error?.message || upstream.status);
      return res.status(502).json({ error: "Image hosting upload failed" });
    }
    return res.status(200).json({ url: result.data.url });
  } catch (error) {
    if (error.code === "auth/argument-error" || error.code === "auth/id-token-expired" || error.code === "auth/invalid-id-token") {
      return res.status(401).json({ error: "Session expired. Please sign in again." });
    }
    console.error("Image upload error:", error.message);
    return res.status(500).json({ error: "Image upload could not be completed" });
  }
};
