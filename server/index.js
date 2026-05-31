const express = require("express");
const cors = require("cors");
const { db, resetDemoData, ensureSchema } = require("./db");
const { createPasswordHash, verifyPassword, signJwt, verifyJwt } = require("./auth");

const app = express();
const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || "127.0.0.1";
const clientOrigin = process.env.CLIENT_ORIGIN || "http://localhost:3000";

app.use(cors({ origin: clientOrigin }));
app.use(express.json({ limit: "10mb" }));

app.get("/api/health", (_request, response) => {
  response.json({ ok: true });
});

app.post("/api/auth/signup", async (request, response) => {
  const { name, email, password } = request.body;
  if (!name || !email || !password) {
    return response.status(400).json({ error: "Name, email, and password are required." });
  }

  const existingUser = await db.get("SELECT id FROM users WHERE email = $1", [email.toLowerCase().trim()]);
  if (existingUser) {
    return response.status(409).json({ error: "An account already exists for that email." });
  }

  const { salt, hash } = createPasswordHash(password);
  const result = await db.run(
    "INSERT INTO users (name, email, password_hash, password_salt) VALUES ($1, $2, $3, $4) RETURNING id",
    [name.trim(), email.toLowerCase().trim(), hash, salt]
  );

  const userId = result.rows[0].id;
  const token = signJwt({ userId });
  response.status(201).json({ token, user: { id: userId, name: name.trim(), email: email.toLowerCase().trim() } });
});

app.post("/api/auth/login", async (request, response) => {
  const { email, password } = request.body;
  if (!email || !password) {
    return response.status(400).json({ error: "Email and password are required." });
  }

  const user = await db.get("SELECT * FROM users WHERE email = $1", [email.toLowerCase().trim()]);
  if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
    return response.status(401).json({ error: "Invalid email or password." });
  }

  const token = signJwt({ userId: user.id });
  response.json({ token, user: { id: user.id, name: user.name, email: user.email } });
});

app.get("/api/profile", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  response.json({ id: user.id, name: user.name, email: user.email, created_at: user.created_at });
});

app.get("/api/summary", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const workouts = await db.query("SELECT * FROM workouts WHERE user_id = $1 ORDER BY date DESC, id DESC", [user.id]);
  const body = await db.query("SELECT * FROM body_measurements WHERE user_id = $1 ORDER BY date DESC, id DESC", [user.id]);
  const photos = await db.query("SELECT * FROM progress_photos WHERE user_id = $1 ORDER BY date DESC, id DESC", [user.id]);

  response.json({ workouts, body, photos });
});

app.post("/api/workouts", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const { date, exercise, sets, reps, weight, notes = "" } = request.body;
  if (!date || !exercise || !isPositiveNumber(sets) || !isPositiveNumber(reps) || !isNumber(weight)) {
    return response.status(400).json({ error: "Workout needs date, exercise, sets, reps, and weight." });
  }

  const result = await db.run(
    `INSERT INTO workouts (user_id, date, exercise, sets, reps, weight, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [user.id, date, exercise, sets, reps, weight, notes]
  );

  response.status(201).json(result.rows[0]);
});

app.delete("/api/workouts/:id", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return response.status(400).json({ error: "Workout id is invalid." });
  }

  const result = await db.run("DELETE FROM workouts WHERE id = $1 AND user_id = $2", [id, user.id]);
  if (result.rowCount === 0) {
    return response.status(404).json({ error: "Workout log not found." });
  }

  response.json({ ok: true });
});

app.post("/api/body", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const { date, weight, waist = null, chest = null, arms = null } = request.body;
  if (!date || !isNumber(weight)) {
    return response.status(400).json({ error: "Body measurement needs date and body weight." });
  }

  const result = await db.run(
    `INSERT INTO body_measurements (user_id, date, weight, waist, chest, arms)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [user.id, date, weight, waist, chest, arms]
  );

  response.status(201).json(result.rows[0]);
});

app.post("/api/photos", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const { date, caption = "", image } = request.body;
  if (!date || !image) {
    return response.status(400).json({ error: "Progress photo needs date and image." });
  }

  const result = await db.run(
    `INSERT INTO progress_photos (user_id, date, caption, image)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [user.id, date, caption, image]
  );

  response.status(201).json(result.rows[0]);
});

app.delete("/api/photos/:id", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return response.status(400).json({ error: "Photo id is invalid." });
  }

  const result = await db.run("DELETE FROM progress_photos WHERE id = $1 AND user_id = $2", [id, user.id]);
  if (result.rowCount === 0) {
    return response.status(404).json({ error: "Photo not found." });
  }

  response.json({ ok: true });
});

app.post("/api/reset", async (request, response) => {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  await resetDemoData(user.id);
  response.json({ ok: true });
});

app.use((_request, response) => {
  response.status(404).json({ error: "Route not found." });
});

// Start server after ensuring DB schema exists
(async () => {
  try {
    await ensureSchema();
    app.listen(port, host, () => {
      console.log(`RepIQ API running on http://${host}:${port}`);
    });
  } catch (err) {
    console.error("Failed to initialize database:", err);
    process.exit(1);
  }
})();

async function getAuthenticatedUser(request) {
  const authorization = request.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : null;
  if (!token) return null;

  const payload = verifyJwt(token);
  if (!payload || !payload.userId) return null;

  return await db.get("SELECT id, name, email, created_at FROM users WHERE id = $1", [payload.userId]);
}

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
