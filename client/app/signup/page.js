"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSignup(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${apiBase}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error || "Unable to create account.");
      }

      window.localStorage.setItem("repiq_token", body.token);
      router.push("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">RepIQ</p>
          <h1>Create account</h1>
        </div>
      </header>

      <main>
        <section className="screen">
          <form className="panel form-stack" onSubmit={handleSignup}>
            <label>
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} required />
            </label>
            <label>
              Email
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </label>
            <label>
              Password
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} />
            </label>
            {error ? <div className="error-state">{error}</div> : null}
            <button className="primary-action full" type="submit" disabled={loading}>
              {loading ? "Signing up…" : "Create account"}
            </button>
          </form>

          <section className="panel">
            <p>Already have an account?</p>
            <Link className="text-button" href="/login">
              Sign in instead
            </Link>
          </section>
        </section>
      </main>
    </div>
  );
}
