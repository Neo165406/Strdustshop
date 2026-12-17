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

// Returns the stock as a number when the product tracks stock, otherwise null.
// (Number(null) is 0, so a null/empty stock must not be treated as "0 in stock".)
function trackedStock(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

// A problem with the customer's order that should be reported back as 4xx.
class OrderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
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
    if (!id || id.length > 128 || id.includes("/") || seen.has(id) || !Number.isInteger(qty) || qty < 1 || qty > 10) {
      return res.status(400).json({ error: "Invalid cart items." });
    }
    seen.add(id);
    normalizedItems.push({ id, qty });
  }

  try {
    const db = getFirestore();
    const refs = normalizedItems.map(item => db.collection("products").doc(item.id));
    const orderRef = db.collection("orders").doc();
    let result;

    // Read stock, check it, decrement it and create the order in ONE transaction,
    // so two customers can't both buy the last unit (and stock actually goes down).
    await db.runTransaction(async tx => {
      const docs = await tx.getAll(...refs);
      const orderItems = [];
      const stockUpdates = [];
      let subtotal = 0;

      for (let i = 0; i < docs.length; i++) {
        const doc = docs[i];
        const requested = normalizedItems[i];
        if (!doc.exists) throw new OrderError(400, "A product in your cart is no longer available.");

        const product = doc.data() || {};
        const price = Number(product.price);
        if (!Number.isFinite(price) || price <= 0) {
          throw new OrderError(400, "A product has an invalid price. Please contact the shop.");
        }

        const stock = trackedStock(product.stock);
        if (stock !== null) {
          if (stock < requested.qty) throw new OrderError(409, "A product does not have enough stock.");
          stockUpdates.push({ ref: doc.ref, qty: requested.qty });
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

      for (const update of stockUpdates) {
        tx.update(update.ref, { stock: admin.firestore.FieldValue.increment(-update.qty) });
      }
      tx.set(orderRef, order);
      result = { invoiceNumber, total: order.total };
    });

    return res.status(201).json(result);
  } catch (error) {
    if (error instanceof OrderError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error("Order creation failed:", error.code || "", error.message);
    // Include the exact error code so a failed order can be diagnosed
    // (e.g. 7 = Firestore PERMISSION_DENIED, 16 = UNAUTHENTICATED, or a config error).
    return res.status(500).json({
      error: "Order could not be submitted right now.",
      code: String(error.code || error.name || "unknown"),
    });
  }
};
