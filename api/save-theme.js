const admin = require("firebase-admin");

const ADMIN_UIDS = [
  "7SCAqsPiImVxSo65ZxBXT9Er8HA3",
  "z8o3VpeObWhV8QQyHDoViPZLyRB2",
  "8iHjt6ua7ifhsebKcJXyNSolRc42"
];

function normalizePrivateKey(value) {
  return String(value || "").replace(/\\n/g, "\n").trim();
}

function getAdminApp() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) throw new Error("Firebase Admin environment variables are not configured");
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey: normalizePrivateKey(privateKey)
      })
    });
  }
  return admin;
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

    const firebaseAdmin = getAdminApp();
    const decoded = await firebaseAdmin.auth().verifyIdToken(authorization.slice(7));
    if (!ADMIN_UIDS.includes(decoded.uid)) return res.status(403).json({ error: "Admin access required" });

    const body = req.body || {};
    const accentColor = typeof body.accentColor === "string" ? body.accentColor.slice(0, 32) : "";
    const heroSub = typeof body.heroSub === "string" ? body.heroSub.slice(0, 300) : "";
    const heroBadge = typeof body.heroBadge === "string" ? body.heroBadge.slice(0, 120) : "";
    const heroOrbitProductIds = Array.isArray(body.heroOrbitProductIds) ? body.heroOrbitProductIds.filter(x => typeof x === "string").slice(0, 100) : [];
    const heroOrbitImages = Array.isArray(body.heroOrbitImages) ? body.heroOrbitImages.slice(0, 12).filter(x =>
      x && typeof x.url === "string" && /^https:\/\//i.test(x.url) && x.url.length <= 2048
    ).map(x => ({ url: x.url, mode: x.mode === "3d" ? "3d" : "normal" })) : [];
    const heroOrbitEnabled = body.heroOrbitEnabled !== false;
    const heroOrbitAutoAdvance = body.heroOrbitAutoAdvance !== false;
    const speed = Number(body.heroOrbitSpeed);
    const heroOrbitSpeed = Number.isFinite(speed) ? Math.max(0.001, Math.min(0.08, speed)) : 0.013;

    await firebaseAdmin.firestore().collection("settings").doc("site").set({
      accentColor,
      heroSub,
      heroBadge,
      heroOrbitProductIds,
      heroOrbitImages,
      heroOrbitEnabled,
      heroOrbitSpeed,
      heroOrbitAutoAdvance,
      updatedAt: firebaseAdmin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Theme save error:", error.message);
    const status = /environment variables/.test(error.message) ? 503 : 500;
    return res.status(status).json({ error: status === 503 ? error.message : "Theme save failed. Check server logs." });
  }
};

module.exports.config = { api: { bodyParser: { sizeLimit: "1mb" } } };
