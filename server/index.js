const express = require("express");
const cors = require("cors");
const { db, resetDemoData } = require("./db");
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

app.post("/api/auth/signup", (request, response) => {
  const { name, email, password } = request.body;
  if (!name || !email || !password) {
    return response.status(400).json({ error: "Name, email, and password are required." });
  }

  const existingUser = db.prepare("SELECT id FROM users WHERE email = ?").get(email.toLowerCase().trim());
  if (existingUser) {
    return response.status(409).json({ error: "An account already exists for that email." });
  }

  const { salt, hash } = createPasswordHash(password);
  const result = db
    .prepare("INSERT INTO users (name, email, password_hash, password_salt) VALUES (?, ?, ?, ?)")
    .run(name.trim(), email.toLowerCase().trim(), hash, salt);

  const token = signJwt({ userId: result.lastInsertRowid });
  response.status(201).json({ token, user: { id: result.lastInsertRowid, name: name.trim(), email: email.toLowerCase().trim() } });
});

app.post("/api/auth/login", (request, response) => {
  const { email, password } = request.body;
  if (!email || !password) {
    return response.status(400).json({ error: "Email and password are required." });
  }

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase().trim());
  if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
    return response.status(401).json({ error: "Invalid email or password." });
  }

  const token = signJwt({ userId: user.id });
  response.json({ token, user: { id: user.id, name: user.name, email: user.email } });
});

app.get("/api/profile", (request, response) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  response.json({ id: user.id, name: user.name, email: user.email, created_at: user.created_at });
});

app.get("/api/summary", (request, response) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  response.json({
    workouts: db.prepare("SELECT * FROM workouts WHERE user_id = ? ORDER BY date DESC, id DESC").all(user.id),
    body: db.prepare("SELECT * FROM body_measurements WHERE user_id = ? ORDER BY date DESC, id DESC").all(user.id),
    photos: db.prepare("SELECT * FROM progress_photos WHERE user_id = ? ORDER BY date DESC, id DESC").all(user.id),
  });
});

app.post("/api/workouts", (request, response) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const { date, exercise, sets, reps, weight, notes = "" } = request.body;
  if (!date || !exercise || !isPositiveNumber(sets) || !isPositiveNumber(reps) || !isNumber(weight)) {
    return response.status(400).json({ error: "Workout needs date, exercise, sets, reps, and weight." });
  }

  const result = db
    .prepare(`
      INSERT INTO workouts (user_id, date, exercise, sets, reps, weight, notes)
      VALUES (@user_id, @date, @exercise, @sets, @reps, @weight, @notes)
    `)
    .run({ user_id: user.id, date, exercise, sets, reps, weight, notes });

  response.status(201).json(db.prepare("SELECT * FROM workouts WHERE id = ?").get(result.lastInsertRowid));
});

app.delete("/api/workouts/:id", (request, response) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return response.status(400).json({ error: "Workout id is invalid." });
  }

  const result = db.prepare("DELETE FROM workouts WHERE id = ? AND user_id = ?").run(id, user.id);
  if (!result.changes) {
    return response.status(404).json({ error: "Workout log not found." });
  }

  response.json({ ok: true });
});

app.post("/api/body", (request, response) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const { date, weight, waist = null, chest = null, arms = null } = request.body;
  if (!date || !isNumber(weight)) {
    return response.status(400).json({ error: "Body measurement needs date and body weight." });
  }

  const result = db
    .prepare(`
      INSERT INTO body_measurements (user_id, date, weight, waist, chest, arms)
      VALUES (@user_id, @date, @weight, @waist, @chest, @arms)
    `)
    .run({ user_id: user.id, date, weight, waist, chest, arms });

  response.status(201).json(db.prepare("SELECT * FROM body_measurements WHERE id = ?").get(result.lastInsertRowid));
});

app.post("/api/photos", (request, response) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  const { date, caption = "", image } = request.body;
  if (!date || !image) {
    return response.status(400).json({ error: "Progress photo needs date and image." });
  }

  const result = db
    .prepare(`
      INSERT INTO progress_photos (user_id, date, caption, image)
      VALUES (@user_id, @date, @caption, @image)
    `)
    .run({ user_id: user.id, date, caption, image });

  response.status(201).json(db.prepare("SELECT * FROM progress_photos WHERE id = ?").get(result.lastInsertRowid));
});

app.post("/api/reset", (request, response) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return response.status(401).json({ error: "Authentication required." });
  }

  resetDemoData(user.id);
  response.json({ ok: true });
});

app.use((_request, response) => {
  response.status(404).json({ error: "Route not found." });
});

app.listen(port, host, () => {
  console.log(`RepIQ API running on http://${host}:${port}`);
});

function getAuthenticatedUser(request) {
  const authorization = request.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : null;
  if (!token) return null;

  const payload = verifyJwt(token);
  if (!payload || !payload.userId) return null;

  return db.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?").get(payload.userId);
}

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
