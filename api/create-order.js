const crypto = require("crypto");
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
    .replace(/\\\\+n/g, "\n")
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

function makeInvoiceNumber() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = type => parts.find(item => item.type === type)?.value || "00";
  return `SD-${part("year")}${part("month")}${part("day")}-${crypto.randomInt(10000000, 100000000)}`;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = req.body || {};
  const customerName = String(body.customerName || "").trim();
  const phone = String(body.phone || "").trim();
  const city = String(body.city || "").trim();
  const address = String(body.address || "").trim();
  const note = String(body.note || "").trim();
  const requestedItems = Array.isArray(body.items) ? body.items : [];

  if (customerName.length < 2 || customerName.length > 100 ||
      !/^01[0-9]{9}$/.test(phone) ||
      city.length < 2 || city.length > 80 ||
      address.length < 6 || address.length > 500 ||
      note.length > 500 ||
      requestedItems.length < 1 || requestedItems.length > 20) {
    return res.status(400).json({ error: "Please check the order details and try again." });
  }

  const normalizedItems = [];
  const seen = new Set();
  for (const item of requestedItems) {
    const id = String(item?.id || "").trim();
    const qty = Number(item?.qty);
    if (!id || id.length > 128 || seen.has(id) || !Number.isInteger(qty) || qty < 1 || qty > 10) {
      return res.status(400).json({ error: "Invalid cart items." });
    }
    seen.add(id);
    normalizedItems.push({ id, qty });
  }

  try {
    const db = getFirestore();
    const products = await Promise.all(normalizedItems.map(item => db.collection("products").doc(item.id).get()));
    const orderItems = [];
    let subtotal = 0;

    for (let i = 0; i < products.length; i++) {
      const doc = products[i];
      const requested = normalizedItems[i];
      if (!doc.exists) return res.status(400).json({ error: "A product in your cart is no longer available." });

      const product = doc.data() || {};
      const price = Number(product.price);
      if (!Number.isFinite(price) || price <= 0) {
        return res.status(400).json({ error: "A product has an invalid price. Please contact the shop." });
      }
      if (Number.isFinite(Number(product.stock)) && Number(product.stock) < requested.qty) {
        return res.status(409).json({ error: "A product does not have enough stock." });
      }

      const images = Array.isArray(product.images) ? product.images : [];
      orderItems.push({
        id: doc.id,
        name: String(product.name || "Product").slice(0, 160),
        price,
        image: typeof images[0] === "string" ? images[0] : "",
        category: String(product.category || "").slice(0, 40),
        qty: requested.qty,
      });
      subtotal += price * requested.qty;
    }

    const deliveryFee = 70;
    const invoiceNumber = makeInvoiceNumber();
    const order = {
      invoiceNumber,
      customerName,
      phone,
      city,
      address,
      note,
      items: orderItems,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      paymentMethod: "COD",
      status: "pending",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection("orders").add(order);
    return res.status(201).json({ invoiceNumber, total: order.total });
  } catch (error) {
    console.error("Order creation failed:", error.message);
    return res.status(500).json({ error: "Order could not be submitted right now." });
  }
};
