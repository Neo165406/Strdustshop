const admin = require("firebase-admin");

function normalizeFirebasePrivateKey(value) {
  let key = String(value || "").replace(/^\uFEFF/, "").trim();

  // Accept either the raw PEM value or a JSON-encoded service-account value.
  if (key.startsWith('"') && key.endsWith('"')) {
    try { key = JSON.parse(key); } catch (_) { key = key.slice(1, -1); }
  }
  if (typeof key === "string" && key.trim().startsWith("{")) {
    const serviceAccount = JSON.parse(key);
    key = serviceAccount.private_key;
  }

  key = String(key || "")
    .replace(/\\+n/g, "\n")
    .replace(/\r\n?/g, "\n")
    .trim();

  if (!/^-----BEGIN (?:PRIVATE KEY|RSA PRIVATE KEY)-----/.test(key) ||
      !/-----END (?:PRIVATE KEY|RSA PRIVATE KEY)-----$/.test(key)) {
    throw new Error("FIREBASE_PRIVATE_KEY must contain a valid PEM private-key block (or service-account JSON)");
  }
  return key;
}

function getFirestore() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Firebase Admin environment variables are not configured");
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey: normalizeFirebasePrivateKey(privateKey),
      }),
    });
  }

  return admin.firestore();
}

// Reduce a Bangladeshi mobile number to its local 01XXXXXXXXX form so that
// "01712345678", "+8801712345678" and "8801712345678" all match.
function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("880")) digits = "0" + digits.slice(3);
  return digits;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const invoice = String(req.body?.invoice || "").trim().toUpperCase();
  const phone = normalizePhone(req.body?.phone);

  if (!/^SD-[0-9]{6}-(?:[0-9]{4}|[0-9]{8})$/.test(invoice) || !/^01[0-9]{9}$/.test(phone)) {
    return res.status(400).json({ error: "Invalid invoice or phone number" });
  }

  try {
    const db = getFirestore();
    const snapshot = await db.collection("orders")
      .where("invoiceNumber", "==", invoice)
      .limit(1)
      .get();

    if (snapshot.empty) return res.status(404).json({ error: "Order not found" });

    const order = snapshot.docs[0].data();
    if (normalizePhone(order.phone) !== phone) {
      return res.status(404).json({ error: "Order not found" });
    }

    // Never expose customer name, full phone, address, or private notes publicly.
    return res.status(200).json({
      invoiceNumber: order.invoiceNumber,
      status: order.status,
      items: Array.isArray(order.items) ? order.items.map(item => ({
        name: String(item.name || ""),
        qty: Number(item.qty || 0),
        price: Number(item.price || 0)
      })) : [],
      total: Number(order.total || 0)
    });
  } catch (error) {
    console.error("Order tracking failed:", error.code || "", error.message);
    return res.status(500).json({
      error: "Unable to track order right now",
      code: String(error.code || error.name || "unknown")
    });
  }
};
