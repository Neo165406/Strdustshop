const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

function getFirestore() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!projectId || !clientEmail || !privateKey) throw new Error("Firebase Admin environment variables are not configured");
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, "\n")
      })
    });
  }
  return admin.firestore();
}

module.exports = async (req, res) => {
  try {
    const template = fs.readFileSync(path.join(process.cwd(), "shop.html"), "utf8");
    const db = getFirestore();
    const snapshot = await db.collection("products")
      .select("name", "description", "category", "images", "price", "originalPrice", "stock", "createdAt")
      .get();

    const products = snapshot.docs.map(doc => {
      const data = doc.data() || {};
      const createdAt = data.createdAt && typeof data.createdAt.seconds === "number"
        ? { seconds: data.createdAt.seconds }
        : null;
      return {
        id: doc.id,
        name: data.name || "",
        description: data.description || "",
        category: data.category || "",
        images: Array.isArray(data.images) ? data.images : [],
        price: data.price,
        originalPrice: data.originalPrice,
        stock: data.stock,
        createdAt
      };
    });

    const payload = JSON.stringify(products)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026");
    const html = template.replace(
      "</head>",
      '<script>window.__STRDUST_INITIAL_PRODUCTS__=' + payload + ';</script></head>'
    );

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).send(html);
  } catch (error) {
    console.error("Shop page render failed:", error.message);
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).send("Shop page is temporarily unavailable.");
  }
};
