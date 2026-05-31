const crypto = require("node:crypto");

const JWT_SECRET = process.env.JWT_SECRET || "repiq-secret";
const JWT_ALGO = "HS256";
const PBKDF2_ITERATIONS = 120_000;
const KEY_LENGTH = 64;
const DIGEST = "sha512";

function createPasswordHash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_LENGTH, DIGEST).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  const computed = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_LENGTH, DIGEST).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(computed, "hex"), Buffer.from(hash, "hex"));
}

function signJwt(payload) {
  const header = { alg: JWT_ALGO, typ: "JWT" };
  const timestamp = Math.floor(Date.now() / 1000);
  const body = { iat: timestamp, exp: timestamp + 60 * 60 * 24 * 7, ...payload };
  const encoded = [header, body].map((item) => base64Url(JSON.stringify(item))).join(".");
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

function verifyJwt(token) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerSegment, payloadSegment, signature] = parts;
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(`${headerSegment}.${payloadSegment}`).digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadSegment, "base64url").toString("utf8"));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function base64Url(value) {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

module.exports = {
  createPasswordHash,
  verifyPassword,
  signJwt,
  verifyJwt,
};
