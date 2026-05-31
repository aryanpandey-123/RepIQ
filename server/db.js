require("dotenv").config();
const { Pool } = require("pg");

const connectionString = process.env.DATABASE_URL || "postgresql://repiq_user:repiq_password@localhost:5432/repiq";
const pool = new Pool({ connectionString });

async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS workouts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      exercise TEXT NOT NULL,
      sets INTEGER NOT NULL,
      reps INTEGER NOT NULL,
      weight DOUBLE PRECISION NOT NULL,
      notes TEXT DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS body_measurements (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      weight DOUBLE PRECISION NOT NULL,
      waist DOUBLE PRECISION,
      chest DOUBLE PRECISION,
      arms DOUBLE PRECISION,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS progress_photos (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      caption TEXT DEFAULT '',
      image TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `);

  // seed demo user if none exists
  const res = await pool.query("SELECT COUNT(*)::int AS count FROM users");
  const count = res.rows[0].count;
  if (count === 0) {
    // create a demo user with password 'demo123'
    const { createPasswordHash } = require("./auth");
    const { salt, hash } = createPasswordHash("demo123");
    const userInsert = await pool.query(
      "INSERT INTO users (name, email, password_hash, password_salt) VALUES ($1, $2, $3, $4) RETURNING id",
      ["Demo User", "demo@repiq.app", hash, salt]
    );
    const defaultUserId = userInsert.rows[0].id;
    await seedDemoData(defaultUserId);
  }
}

async function seedDemoData(userId) {
  const today = new Date().toISOString().slice(0, 10);
  const offsetDate = (days) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const insertWorkoutText = `
      INSERT INTO workouts (user_id, date, exercise, sets, reps, weight, notes)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `;
    await client.query(insertWorkoutText, [userId, today, "Bench press", 3, 8, 135, "Smooth reps"]);
    await client.query(insertWorkoutText, [userId, today, "Lat pulldown", 4, 10, 110, ""]);
    await client.query(insertWorkoutText, [userId, offsetDate(-3), "Back squat", 3, 5, 185, "Last set was hard"]);

    const insertBodyText = `
      INSERT INTO body_measurements (user_id, date, weight, waist, chest, arms)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;
    await client.query(insertBodyText, [userId, offsetDate(-21), 181.8, 33.2, 41.5, 14.6]);
    await client.query(insertBodyText, [userId, offsetDate(-14), 180.9, 32.8, 41.7, 14.8]);
    await client.query(insertBodyText, [userId, offsetDate(-7), 179.6, 32.4, 42, 15]);

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function resetDemoData(userId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM progress_photos WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM body_measurements WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM workouts WHERE user_id = $1", [userId]);
    await seedDemoData(userId);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Convenience helpers matching a simple API used by the rest of the app
const db = {
  query: (text, params) => pool.query(text, params).then((r) => r.rows),
  get: async (text, params) => {
    const r = await pool.query(text, params);
    return r.rows[0] || null;
  },
  run: async (text, params) => {
    const r = await pool.query(text, params);
    return { rowCount: r.rowCount, rows: r.rows };
  },
};

module.exports = { db, ensureSchema, resetDemoData };
