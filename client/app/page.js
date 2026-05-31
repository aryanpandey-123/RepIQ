"use client";

import { useEffect, useMemo, useState } from "react";

const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
const today = new Date().toISOString().slice(0, 10);

const initialForms = {
  workout: { date: today, exercise: "", sets: 3, reps: 8, weight: 135, notes: "" },
  body: { date: today, weight: "", waist: "", chest: "", arms: "" },
  photo: { date: today, caption: "", image: "" },
};

export default function Home() {
  const [activeScreen, setActiveScreen] = useState("home");
  const [data, setData] = useState({ workouts: [], body: [], photos: [] });
  const [forms, setForms] = useState(initialForms);
  const [error, setError] = useState("");
  const [historyDate, setHistoryDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState("");
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const prs = useMemo(() => getPrs(data.workouts), [data.workouts]);
  const sortedWorkouts = useMemo(() => [...data.workouts].sort(sortNewest), [data.workouts]);
  const sortedBody = useMemo(() => [...data.body].sort(sortNewest), [data.body]);
  const sortedPhotos = useMemo(() => [...data.photos].sort(sortNewest), [data.photos]);
  const workoutHistory = useMemo(() => groupWorkoutsByDate(sortedWorkouts, historyDate), [sortedWorkouts, historyDate]);
  const screenTitle = screens.find((screen) => screen.id === activeScreen)?.label || "Home";
  const todaysWorkouts = sortedWorkouts.filter((item) => item.date === today);
  const weeklySets = data.workouts
    .filter((item) => new Date(`${item.date}T00:00:00`) >= sixDaysAgo())
    .reduce((sum, item) => sum + item.sets, 0);

  useEffect(() => {
    const storedToken = window.localStorage.getItem("repiq_token");
    if (storedToken) {
      setToken(storedToken);
      loadProfile(storedToken);
    } else {
      setAuthReady(true);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadData();
    } else if (authReady) {
      setLoading(false);
    }
  }, [user, authReady]);

  async function loadProfile(authToken) {
    try {
      setLoading(true);
      setError("");
      const response = await fetch(`${apiBase}/profile`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!response.ok) throw new Error("Not signed in");
      const profile = await response.json();
      setUser(profile);
      setAuthReady(true);
      setError("");
    } catch (err) {
      window.localStorage.removeItem("repiq_token");
      setToken("");
      setUser(null);
      setAuthReady(true);
      setError("");
    } finally {
      setLoading(false);
    }
  }

  async function loadData() {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");
      const response = await fetch(`${apiBase}/summary`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401) {
        logout();
        return;
      }

      if (!response.ok) throw new Error("Could not load workout data.");
      setData(await response.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function authHeaders() {
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function postJson(path, payload) {
    const response = await fetch(`${apiBase}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) logout();
      throw new Error(body.error || "Save failed.");
    }
    return response.json();
  }

  async function saveWorkout(event) {
    event.preventDefault();
    try {
      setError("");
      await postJson("/workouts", {
        ...forms.workout,
        exercise: titleCase(forms.workout.exercise.trim()),
        sets: Number(forms.workout.sets),
        reps: Number(forms.workout.reps),
        weight: Number(forms.workout.weight),
      });
      setForms((current) => ({ ...current, workout: { ...initialForms.workout, date: today } }));
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteWorkout(id) {
    if (!window.confirm("Delete this workout log?")) return;

    try {
      setError("");
      const response = await fetch(`${apiBase}/workouts/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Delete failed.");
      }
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveBody(event) {
    event.preventDefault();
    try {
      setError("");
      await postJson("/body", {
        date: forms.body.date,
        weight: Number(forms.body.weight),
        waist: numberOrNull(forms.body.waist),
        chest: numberOrNull(forms.body.chest),
        arms: numberOrNull(forms.body.arms),
      });
      setForms((current) => ({ ...current, body: { ...initialForms.body, date: today } }));
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function savePhoto(event) {
    event.preventDefault();
    try {
      setError("");
      await postJson("/photos", forms.photo);
      setForms((current) => ({ ...current, photo: { ...initialForms.photo, date: today } }));
      event.currentTarget.reset();
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function resetDemo() {
    try {
      setError("");
      await postJson("/reset", {});
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function deletePhoto(id) {
    if (!confirm("Delete this photo?")) return;
    try {
      setError("");
      await fetch(`/api/photos/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function logout() {
    window.localStorage.removeItem("repiq_token");
    setToken("");
    setUser(null);
    setData({ workouts: [], body: [], photos: [] });
    setLoading(false);
  }

  function updateForm(form, field, value) {
    setForms((current) => ({ ...current, [form]: { ...current[form], [field]: value } }));
  }

  async function handlePhotoFile(file) {
    if (!file) return;
    updateForm("photo", "image", await readFile(file));
  }

  function renderAuthShell() {
    if (!authReady) {
      return <div className="empty">Checking authentication…</div>;
    }

    if (!user) {
      return (
        <section className="screen">
          <section className="panel">
            <div className="section-head">
              <div>
                <p className="eyebrow">Welcome to RepIQ</p>
                <h2>Track workouts with your own account</h2>
              </div>
            </div>
            <p>Sign up to save your workouts, measurements, and photos. Then come back and access your profile anytime.</p>
            <div className="form-stack">
              <a className="primary-action full" href="/signup">
                Create account
              </a>
              <a className="text-button" href="/login">
                Sign in
              </a>
            </div>
          </section>
          <section className="panel">
            <h2>Demo login</h2>
            <p>Use <strong>demo@repiq.app</strong> / <strong>demo123</strong> to try the app instantly.</p>
          </section>
        </section>
      );
    }

    return null;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">RepIQ</p>
          <h1>{screenTitle}</h1>
        </div>
        <div className="topbar-actions">
          {user ? (
            <>
              <span>{user.name}</span>
              <a className="text-button" href="/profile">
                Profile
              </a>
              <button className="icon-button" type="button" onClick={logout} title="Log out">
                <span aria-hidden="true">⎋</span>
              </button>
            </>
          ) : (
            <>
              <a className="text-button" href="/login">
                Sign in
              </a>
              <a className="text-button" href="/signup">
                Sign up
              </a>
            </>
          )}
        </div>
      </header>

      <main>
        {error ? <div className="error-state">{error}</div> : null}
        {loading ? <div className="empty">Loading your training log...</div> : null}
        {!user && renderAuthShell()}

        {user && !loading ? (
          <>
            {activeScreen === "home" ? (
              <section className="screen">
                <div className="hero-band">
                  <div>
                    <p className="muted">This week</p>
                    <strong>{weeklySets}</strong>
                    <span>sets logged</span>
                  </div>
                  <button className="primary-action" type="button" onClick={() => setActiveScreen("log")}>Log workout</button>
                </div>

                <div className="stat-grid">
                  <article>
                    <span>Workouts</span>
                    <strong>{data.workouts.length}</strong>
                  </article>
                  <article>
                    <span>Total volume</span>
                    <strong>{formatWeight(totalVolume(data.workouts))}</strong>
                  </article>
                  <article>
                    <span>Latest PR</span>
                    <strong>{prs[0] ? `${prs[0].exercise} ${formatWeight(prs[0].weight)}` : "None"}</strong>
                  </article>
                </div>

                <section className="panel">
                  <div className="section-head">
                    <h2>Recent workouts</h2>
                    <button className="text-button" type="button" onClick={() => setActiveScreen("log")}>Add</button>
                  </div>
                  <WorkoutList items={sortedWorkouts.slice(0, 5)} emptyText="No workouts logged yet." />
                </section>
              </section>
            ) : null}

            {activeScreen === "log" ? (
              <section className="screen">
                <form className="panel form-stack" onSubmit={saveWorkout}>
                  <div className="section-head">
                    <h2>Workout</h2>
                    <input type="date" value={forms.workout.date} onChange={(event) => updateForm("workout", "date", event.target.value)} required />
                  </div>
                  <label>
                    Exercise
                    <input value={forms.workout.exercise} list="exerciseSuggestions" placeholder="Bench press" onChange={(event) => updateForm("workout", "exercise", event.target.value)} required />
                  </label>
                  <datalist id="exerciseSuggestions">
                    {[...new Set(data.workouts.map((item) => item.exercise))].sort().map((exercise) => (
                      <option key={exercise} value={exercise} />
                    ))}
                  </datalist>
                  <div className="three-cols">
                    <label>
                      Sets
                      <input type="number" min="1" max="20" value={forms.workout.sets} onChange={(event) => updateForm("workout", "sets", event.target.value)} required />
                    </label>
                    <label>
                      Reps
                      <input type="number" min="1" max="100" value={forms.workout.reps} onChange={(event) => updateForm("workout", "reps", event.target.value)} required />
                    </label>
                    <label>
                      Weight
                      <input type="number" min="0" step="2.5" value={forms.workout.weight} onChange={(event) => updateForm("workout", "weight", event.target.value)} required />
                    </label>
                  </div>
                  <label>
                    Notes
                    <textarea rows="3" placeholder="How did it feel?" value={forms.workout.notes} onChange={(event) => updateForm("workout", "notes", event.target.value)} />
                  </label>
                  <button className="primary-action full" type="submit">Save set</button>
                </form>

                <section className="panel">
                  <div className="section-head">
                    <h2>Today</h2>
                    <span className="pill">{formatWeight(totalVolume(todaysWorkouts))}</span>
                  </div>
                  <WorkoutList items={todaysWorkouts} emptyText="Nothing logged today." />
                </section>
              </section>
            ) : null}

            {activeScreen === "body" ? (
              <section className="screen">
                <form className="panel form-stack" onSubmit={saveBody}>
                  <div className="section-head">
                    <h2>Measurement</h2>
                    <input type="date" value={forms.body.date} onChange={(event) => updateForm("body", "date", event.target.value)} required />
                  </div>
                  <div className="two-cols">
                    <label>
                      Body weight
                      <input type="number" min="0" step="0.1" placeholder="180" value={forms.body.weight} onChange={(event) => updateForm("body", "weight", event.target.value)} required />
                    </label>
                    <label>
                      Waist
                      <input type="number" min="0" step="0.1" placeholder="32" value={forms.body.waist} onChange={(event) => updateForm("body", "waist", event.target.value)} />
                    </label>
                    <label>
                      Chest
                      <input type="number" min="0" step="0.1" placeholder="42" value={forms.body.chest} onChange={(event) => updateForm("body", "chest", event.target.value)} />
                    </label>
                    <label>
                      Arms
                      <input type="number" min="0" step="0.1" placeholder="15" value={forms.body.arms} onChange={(event) => updateForm("body", "arms", event.target.value)} />
                    </label>
                  </div>
                  <button className="primary-action full" type="submit">Save measurement</button>
                </form>

                <section className="panel">
                  <div className="section-head">
                    <h2>Body trend</h2>
                    <span className="pill">lb / in</span>
                  </div>
                  <BodyChart items={[...sortedBody].reverse()} />
                  <BodyList items={sortedBody.slice(0, 5)} />
                </section>

                <form className="panel form-stack" onSubmit={savePhoto}>
                  <div className="section-head">
                    <h2>Progress photo</h2>
                    <input type="date" value={forms.photo.date} onChange={(event) => updateForm("photo", "date", event.target.value)} required />
                  </div>
                  <label>
                    Photo
                    <input type="file" accept="image/*" onChange={(event) => handlePhotoFile(event.target.files?.[0])} required />
                  </label>
                  <label>
                    Caption
                    <input placeholder="Front relaxed, week 4" value={forms.photo.caption} onChange={(event) => updateForm("photo", "caption", event.target.value)} />
                  </label>
                  <button className="primary-action full" type="submit" disabled={!forms.photo.image}>Add photo</button>
                </form>

                <section className="photo-grid">
                  {sortedPhotos.length ? sortedPhotos.map((photo) => <PhotoCard key={photo.id} photo={photo} />) : <div className="empty">Add progress photos to compare your physique over time.</div>}
                </section>
              </section>
            ) : null}

            {activeScreen === "history" ? (
              <section className="screen">
                <div className="history-search">
                  <label>
                    Search by date
                    <input type="date" value={historyDate} onChange={(event) => setHistoryDate(event.target.value)} />
                  </label>
                  {historyDate ? (
                    <button className="text-button" type="button" onClick={() => setHistoryDate("")}>Clear</button>
                  ) : null}
                </div>

                {workoutHistory.length ? (
                  <div className="history-list">
                    {workoutHistory.map((group) => (
                      <section className="panel history-day" key={group.date}>
                        <div className="section-head">
                          <div>
                            <p className="eyebrow">{formatLongDate(group.date)}</p>
                            <h2>{group.items.length} exercise{group.items.length === 1 ? "" : "s"}</h2>
                          </div>
                          <span className="pill">{formatWeight(totalVolume(group.items))}</span>
                        </div>
                        <WorkoutList items={group.items} emptyText="No workouts for this date." onDelete={deleteWorkout} />
                      </section>
                    ))}
                  </div>
                ) : (
                  <div className="empty">{historyDate ? "No workouts found for that date." : "Your date-wise workout history will appear here."}</div>
                )}
              </section>
            ) : null}

            {activeScreen === "prs" ? (
              <section className="screen">
                <section className="panel">
                  <div className="section-head">
                    <h2>Personal records</h2>
                    <span className="pill">{prs.length}</span>
                  </div>
                  <div className="pr-grid">
                    {prs.length ? prs.map((pr) => <PrCard key={pr.exercise} pr={pr} />) : <div className="empty">PRs appear automatically when you log heavier sets.</div>}
                  </div>
                </section>
              </section>
            ) : null}
          </>
        ) : null}
      </main>

      {user ? (
        <nav className="bottom-nav" aria-label="Main navigation">
          {screens.map((screen) => (
            <button key={screen.id} className={`${activeScreen === screen.id ? "active" : ""} ${screen.id === "log" ? "log-tab" : ""}`} type="button" onClick={() => setActiveScreen(screen.id)}>
              <span>{screen.icon}</span>
              {screen.label}
            </button>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

const screens = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "history", label: "History", icon: "≡" },
  { id: "log", label: "Log", icon: "＋" },
  { id: "prs", label: "PRs", icon: "★" },
  { id: "body", label: "Body", icon: "◌" },
];

function WorkoutList({ items, emptyText, onDelete }) {
  if (!items.length) return <div className="empty">{emptyText}</div>;
  return (
    <div className="timeline">
      {items.map((item) => (
        <article className="item" key={item.id}>
          <div className="item-row">
            <span className="item-title">{item.exercise}</span>
            <div className="item-actions">
              <span className="pill">{formatDate(item.date)}</span>
              {onDelete ? (
                <button className="delete-button" type="button" aria-label={`Delete ${item.exercise} log`} onClick={() => onDelete(item.id)}>
                  Delete
                </button>
              ) : null}
            </div>
          </div>
          <span className="item-meta">
            {item.sets} x {item.reps} at {formatWeight(item.weight)} · {formatWeight(item.sets * item.reps * item.weight)} volume
          </span>
          {item.notes ? <span className="item-meta">{item.notes}</span> : null}
        </article>
      ))}
    </div>
  );
}

function BodyList({ items }) {
  if (!items.length) return <div className="empty">No body measurements yet.</div>;
  return (
    <div className="compact-list">
      {items.map((item) => {
        const extras = [
          item.waist ? `Waist ${item.waist} in` : "",
          item.chest ? `Chest ${item.chest} in` : "",
          item.arms ? `Arms ${item.arms} in` : "",
        ].filter(Boolean);
        return (
          <article className="item" key={item.id}>
            <div className="item-row">
              <span className="item-title">{item.weight} lb</span>
              <span className="pill">{formatDate(item.date)}</span>
            </div>
            <span className="item-meta">{extras.join(" · ") || "No circumference measurements"}</span>
          </article>
        );
      })}
    </div>
  );
}

function BodyChart({ items }) {
  const recent = items.slice(-8);
  if (!recent.length) return <div className="chart"><div className="empty">Add measurements to see a trend.</div></div>;
  const weights = recent.map((item) => item.weight);
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  const range = Math.max(max - min, 1);

  return (
    <div className="chart" aria-label="Body weight trend">
      {recent.map((item) => {
        const height = 24 + ((item.weight - min) / range) * 96;
        return <div className="bar" key={item.id} title={`${formatDate(item.date)} · ${item.weight} lb`} style={{ height }} />;
      })}
    </div>
  );
}

function PrCard({ pr }) {
  return (
    <article className="pr-card">
      <span>{pr.exercise}</span>
      <strong>{formatWeight(pr.weight)}</strong>
      <span>
        {pr.reps} reps · {formatDate(pr.date)}
      </span>
    </article>
  );
}

function PhotoCard({ photo, onDelete }) {
  return (
    <article className="photo-card">
      <img src={photo.image} alt={photo.caption || "Progress photo"} />
      <div>
        <strong>{photo.caption || "Progress photo"}</strong>
        <span className="item-meta">{formatDate(photo.date)}</span>
        {onDelete && <button onClick={() => onDelete(photo.id)} className="delete-btn">Delete</button>}
      </div>
    </article>
  );
}

function getPrs(workouts) {
  const bestByExercise = new Map();
  workouts.forEach((item) => {
    const current = bestByExercise.get(item.exercise);
    if (!current || item.weight > current.weight || (item.weight === current.weight && item.reps > current.reps)) {
      bestByExercise.set(item.exercise, item);
    }
  });
  return [...bestByExercise.values()].sort((a, b) => b.weight - a.weight);
}

function totalVolume(workouts) {
  return workouts.reduce((sum, item) => sum + item.sets * item.reps * item.weight, 0);
}

function groupWorkoutsByDate(workouts, dateFilter = "") {
  const groups = new Map();
  workouts.filter((item) => !dateFilter || item.date === dateFilter).forEach((item) => {
    if (!groups.has(item.date)) groups.set(item.date, []);
    groups.get(item.date).push(item);
  });
  return [...groups.entries()].map(([date, items]) => ({ date, items }));
}

function sixDaysAgo() {
  const date = new Date();
  date.setDate(date.getDate() - 6);
  return date;
}

function sortNewest(a, b) {
  return b.date.localeCompare(a.date);
}

function formatDate(date) {
  // Normalize date to YYYY-MM-DD format string
  let dateStr = date;
  if (date instanceof Date) {
    dateStr = date.toISOString().slice(0, 10);
  } else if (typeof date === 'string' && date.length > 10) {
    // Handle ISO timestamp strings like "2026-05-31T00:00:00Z"
    dateStr = date.slice(0, 10);
  }
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(`${dateStr}T00:00:00`));
}

function formatLongDate(date) {
  // Normalize date to YYYY-MM-DD format string
  let dateStr = date;
  if (date instanceof Date) {
    dateStr = date.toISOString().slice(0, 10);
  } else if (typeof date === 'string' && date.length > 10) {
    // Handle ISO timestamp strings like "2026-05-31T00:00:00Z"
    dateStr = date.slice(0, 10);
  }
  return new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric" }).format(new Date(`${dateStr}T00:00:00`));
}

function formatWeight(value) {
  return `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 })} lb`;
}

function numberOrNull(value) {
  return value === "" ? null : Number(value);
}

function titleCase(value) {
  return value.replace(/\w\S*/g, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase());
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
