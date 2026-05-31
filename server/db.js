const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { createPasswordHash } = require("./auth");

const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, "repiq.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function addColumnIfMissing(table, columnDefinition) {
  const columnName = columnDefinition.split(" ")[0];
  const exists = db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .some((column) => column.name === columnName);

  if (!exists) {
    db.prepare(`ALTER TABLE ${table} ADD COLUMN ${columnDefinition}`).run();
  }
}

function getUserTableCount() {
  return db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
}

function ensureSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      exercise TEXT NOT NULL,
      sets INTEGER NOT NULL,
      reps INTEGER NOT NULL,
      weight REAL NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS body_measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      weight REAL NOT NULL,
      waist REAL,
      chest REAL,
      arms REAL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS progress_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      caption TEXT DEFAULT '',
      image TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  addColumnIfMissing("workouts", "user_id INTEGER NOT NULL DEFAULT 1");
  addColumnIfMissing("body_measurements", "user_id INTEGER NOT NULL DEFAULT 1");
  addColumnIfMissing("progress_photos", "user_id INTEGER NOT NULL DEFAULT 1");

  if (getUserTableCount() === 0) {
    const { salt, hash } = createPasswordHash("demo123");
    const demoUser = db
      .prepare(`INSERT INTO users (name, email, password_hash, password_salt) VALUES (?, ?, ?, ?)`)
      .run("Demo User", "demo@repiq.app", hash, salt);

    const defaultUserId = demoUser.lastInsertRowid;
    db.prepare("UPDATE workouts SET user_id = ? WHERE user_id IS NULL").run(defaultUserId);
    db.prepare("UPDATE body_measurements SET user_id = ? WHERE user_id IS NULL").run(defaultUserId);
    db.prepare("UPDATE progress_photos SET user_id = ? WHERE user_id IS NULL").run(defaultUserId);

    seedDemoData(defaultUserId);
  }
}

function seedDemoData(userId) {
  const today = new Date().toISOString().slice(0, 10);
  const offsetDate = (days) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };

  const insertWorkout = db.prepare(`
    INSERT INTO workouts (user_id, date, exercise, sets, reps, weight, notes)
    VALUES (@user_id, @date, @exercise, @sets, @reps, @weight, @notes)
  `);
  const insertBody = db.prepare(`
    INSERT INTO body_measurements (user_id, date, weight, waist, chest, arms)
    VALUES (@user_id, @date, @weight, @waist, @chest, @arms)
  `);

  const seed = db.transaction(() => {
    [
      { date: today, exercise: "Bench press", sets: 3, reps: 8, weight: 135, notes: "Smooth reps" },
      { date: today, exercise: "Lat pulldown", sets: 4, reps: 10, weight: 110, notes: "" },
      { date: offsetDate(-3), exercise: "Back squat", sets: 3, reps: 5, weight: 185, notes: "Last set was hard" },
    ].forEach((item) => insertWorkout.run({ user_id: userId, ...item }));

    [
      { date: offsetDate(-21), weight: 181.8, waist: 33.2, chest: 41.5, arms: 14.6 },
      { date: offsetDate(-14), weight: 180.9, waist: 32.8, chest: 41.7, arms: 14.8 },
      { date: offsetDate(-7), weight: 179.6, waist: 32.4, chest: 42, arms: 15 },
    ].forEach((item) => insertBody.run({ user_id: userId, ...item }));
  });

  seed();
}

function resetDemoData(userId) {
  const reset = db.transaction(() => {
    db.prepare("DELETE FROM progress_photos WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM body_measurements WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM workouts WHERE user_id = ?").run(userId);
    seedDemoData(userId);
  });
  reset();
}

ensureSchema();

module.exports = { db, resetDemoData };
