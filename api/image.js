const sharp = require("sharp");

const ALLOWED_HOSTS = new Set(["i.ibb.co"]);
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const ALLOWED_WIDTHS = new Set([320, 480, 640, 800, 960, 1200]);

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).end();
  }

  let source;
  try {
    source = new URL(String(req.query.url || ""));
  } catch (_) {
    return res.status(400).send("Invalid image URL");
  }

  if (source.protocol !== "https:" || !ALLOWED_HOSTS.has(source.hostname) || source.username || source.password) {
    return res.status(400).send("Image host is not allowed");
  }

  const requestedWidth = Number.parseInt(String(req.query.w || "640"), 10);
  const width = ALLOWED_WIDTHS.has(requestedWidth) ? requestedWidth : 640;

  try {
    const upstream = await fetch(source.href, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { Accept: "image/avif,image/webp,image/png,image/jpeg" }
    });

    if (!upstream.ok) return res.status(502).send("Image source unavailable");
    const contentType = String(upstream.headers.get("content-type") || "").split(";")[0].toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(contentType)) {
      return res.status(415).send("Unsupported image format");
    }

    const declaredSize = Number(upstream.headers.get("content-length") || 0);
    if (declaredSize > MAX_SOURCE_BYTES) return res.status(413).send("Image is too large");

    const input = Buffer.from(await upstream.arrayBuffer());
    if (!input.length || input.length > MAX_SOURCE_BYTES) return res.status(413).send("Image is too large");

    const output = await sharp(input, { limitInputPixels: 40000000 })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 76, effort: 4 })
      .toBuffer();

    res.setHeader("Content-Type", "image/webp");
    res.setHeader("Content-Length", String(output.length));
    res.setHeader("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Vary", "Accept");
    if (req.method === "HEAD") return res.status(200).end();
    return res.status(200).send(output);
  } catch (error) {
    console.error("Image optimization failed:", error.message);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).send("Image optimization unavailable");
  }
};
