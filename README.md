# RepIQ Workout App

A full-stack workout tracker for logging exercises, body measurements, progress photos, and personal records.

## Tech Stack

- Frontend: React with Next.js
- Backend: Node.js with Express
- Database: Docker + Postgres
            

SQLite is a good default for this app because it is fast, simple to run locally, and works well for personal progress data. The Express API keeps the database isolated so it can later be swapped for Postgres or another hosted database.

## Run Locally

```bash
npm install
npm run dev
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:4000/api

The database is created automatically at `server/data/repiq.db`.
