const admin = require("firebase-admin");
const crypto = require("crypto");

const PROTOCOL_VERSION = "2025-03-26";
const PRODUCT_FIELDS = ["name", "description", "category", "price", "originalPrice", "stock", "images", "featured", "bestSeller"];

function normalizeFirebasePrivateKey(value) {
  let key = String(value || "").replace(/^\uFEFF/, "").trim();
  if (key.startsWith('"') && key.endsWith('"')) {
    try { key = JSON.parse(key); } catch (_) { key = key.slice(1, -1); }
  }
  if (typeof key === "string" && key.trim().startsWith("{")) {
    key = JSON.parse(key).private_key;
  }
  key = String(key || "").replace(/\\+n/g, "\n").replace(/\r\n?/g, "\n").trim();
  if (!/^-----BEGIN (?:PRIVATE KEY|RSA PRIVATE KEY)-----/.test(key) ||
      !/-----END (?:PRIVATE KEY|RSA PRIVATE KEY)-----$/.test(key)) {
    throw new Error("FIREBASE_PRIVATE_KEY must contain a valid PEM private-key block (or service-account JSON)");
  }
  return key;
}

function getDb() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) throw new Error("Firebase Admin environment variables are not configured");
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

function authorized(req) {
  const expected = process.env.MCP_ACCESS_TOKEN || "";
  const header = String(req.headers.authorization || "");
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function toolResult(data) {
  // MCP requires structuredContent to be a JSON object; products_list returns an
  // array, which strict clients reject. Wrap arrays so every result is an object.
  const structured = Array.isArray(data) ? { items: data } : data;
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: structured };
}

function errorResult(message) {
  return { content: [{ type: "text", text: message }], isError: true };
}

const TOOLS = [
  {
    name: "products_list",
    description: "List StrDust products. Returns product IDs and catalogue fields; maximum 50 per call.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 50, default: 25 },
        category: { type: "string", description: "Optional exact category filter" }
      },
      additionalProperties: false
    }
  },
  {
    name: "product_get",
    description: "Get one product by its Firestore document ID.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", minLength: 1, maxLength: 128 } },
      required: ["id"],
      additionalProperties: false
    }
  },
  {
    name: "product_create",
    description: "Create a product. Only catalogue fields are accepted; no arbitrary Firestore paths.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 2, maxLength: 160 },
        description: { type: "string", maxLength: 5000 },
        category: { type: "string", minLength: 1, maxLength: 60 },
        price: { type: "number", exclusiveMinimum: 0 },
        originalPrice: { type: "number", minimum: 0 },
        stock: { type: "integer", minimum: 0 },
        images: { type: "array", items: { type: "string", maxLength: 2000 }, maxItems: 10 },
        featured: { type: "boolean" },
        bestSeller: { type: "boolean" }
      },
      required: ["name", "category", "price"],
      additionalProperties: false
    }
  },
  {
    name: "product_update",
    description: "Update an existing product using an allowlist of catalogue fields. Does not support deletion.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", minLength: 1, maxLength: 128 },
        name: { type: "string", minLength: 2, maxLength: 160 },
        description: { type: "string", maxLength: 5000 },
        category: { type: "string", minLength: 1, maxLength: 60 },
        price: { type: "number", exclusiveMinimum: 0 },
        originalPrice: { type: "number", minimum: 0 },
        stock: { type: "integer", minimum: 0 },
        images: { type: "array", items: { type: "string", maxLength: 2000 }, maxItems: 10 },
        featured: { type: "boolean" },
        bestSeller: { type: "boolean" }
      },
      required: ["id"],
      additionalProperties: false
    }
  },
  {
    name: "orders_summary",
    description: "Get aggregate order counts and sales totals by status. Does not expose customer names, phone numbers, addresses, or notes.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  }
];

function safeProduct(id, data) {
  const out = { id };
  for (const key of PRODUCT_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(data || {}, key)) out[key] = data[key];
  }
  return out;
}

function validateProduct(data, partial) {
  const out = {};
  for (const key of PRODUCT_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
    const value = data[key];
    if (key === "name" || key === "category" || key === "description") {
      if (typeof value !== "string") throw new Error(key + " must be text");
      const max = key === "description" ? 5000 : key === "name" ? 160 : 60;
      const min = key === "description" ? 0 : key === "name" ? 2 : 1;
      if (value.length < min || value.length > max) throw new Error("Invalid " + key + " length");
    } else if (key === "price" || key === "originalPrice") {
      if (typeof value !== "number" || !Number.isFinite(value) || (key === "price" ? value <= 0 : value < 0)) throw new Error("Invalid " + key);
    } else if (key === "stock") {
      if (!Number.isInteger(value) || value < 0) throw new Error("stock must be a non-negative integer");
    } else if (key === "images") {
      if (!Array.isArray(value) || value.length > 10 || value.some(x => typeof x !== "string" || x.length > 2000)) throw new Error("images must be an array of up to 10 URL strings");
      if (value.some(x => { try { return new URL(x).protocol !== "https:"; } catch (_) { return true; } })) throw new Error("Product image URLs must use HTTPS");
    } else if (key === "featured" || key === "bestSeller") {
      if (typeof value !== "boolean") throw new Error(key + " must be boolean");
    }
    out[key] = value;
  }
  if (!partial && (!out.name || !out.category || !(out.price > 0))) throw new Error("name, category, and positive price are required");
  if (partial && Object.keys(out).length === 0) throw new Error("Provide at least one product field to update");
  return out;
}

async function callTool(name, args) {
  const db = getDb();
  if (name === "products_list") {
    const limit = Math.min(50, Math.max(1, Number.isInteger(args.limit) ? args.limit : 25));
    let query = db.collection("products");
    if (typeof args.category === "string" && args.category.trim()) query = query.where("category", "==", args.category.trim());
    const snap = await query.limit(limit).get();
    return snap.docs.map(d => safeProduct(d.id, d.data()));
  }
  if (name === "product_get") {
    const id = String(args.id || "").trim();
    if (!id || id.length > 128) throw new Error("Invalid product ID");
    const snap = await db.collection("products").doc(id).get();
    if (!snap.exists) throw new Error("Product not found");
    return safeProduct(snap.id, snap.data());
  }
  if (name === "product_create") {
    const data = validateProduct(args, false);
    data.createdAt = admin.firestore.FieldValue.serverTimestamp();
    const ref = await db.collection("products").add(data);
    return { success: true, id: ref.id, message: "Product created" };
  }
  if (name === "product_update") {
    const id = String(args.id || "").trim();
    if (!id || id.length > 128) throw new Error("Invalid product ID");
    const data = validateProduct(Object.fromEntries(Object.entries(args).filter(([key]) => key !== "id")), true);
    const ref = db.collection("products").doc(id);
    await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("Product not found");
      tx.update(ref, { ...data, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    });
    return { success: true, id, updatedFields: Object.keys(data) };
  }
  if (name === "orders_summary") {
    const snap = await db.collection("orders").get();
    const summary = { totalOrders: snap.size, totalSales: 0, byStatus: {} };
    for (const doc of snap.docs) {
      const order = doc.data() || {};
      const status = String(order.status || "unknown").slice(0, 40);
      summary.byStatus[status] = (summary.byStatus[status] || 0) + 1;
      const total = Number(order.total);
      if (Number.isFinite(total) && total > 0) summary.totalSales += total;
    }
    return summary;
  }
  throw new Error("Unknown tool");
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "Authorization");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!authorized(req)) return res.status(401).json({ error: "Unauthorized" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (_) { return res.status(400).json({ error: "Invalid JSON" }); }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return res.status(400).json({ error: "Invalid JSON-RPC request" });
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return res.status(400).json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32600, message: "Invalid Request" } });
  }
  if (body.method.startsWith("notifications/")) return res.status(202).end();

  const id = body.id ?? null;
  try {
    let result;
    if (body.method === "initialize") {
      result = {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "strdust-firestore", version: "1.0.0" }
      };
    } else if (body.method === "ping") {
      result = {};
    } else if (body.method === "tools/list") {
      result = { tools: TOOLS };
    } else if (body.method === "tools/call") {
      const name = body.params?.name;
      const args = body.params?.arguments || {};
      if (!TOOLS.some(tool => tool.name === name)) throw new Error("Unknown tool");
      result = await callTool(name, args);
      result = toolResult(result);
    } else {
      return res.status(200).json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
    }
    if (id === null) return res.status(202).end();
    return res.status(200).json({ jsonrpc: "2.0", id, result });
  } catch (error) {
    console.error("StrDust MCP request failed:", error.message);
    if (body.method === "tools/call") {
      return res.status(200).json({ jsonrpc: "2.0", id, result: errorResult(error.message || "Tool execution failed") });
    }
    return res.status(200).json({ jsonrpc: "2.0", id, error: { code: -32000, message: error.message || "Server error" } });
  }
};
