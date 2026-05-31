"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = window.localStorage.getItem("repiq_token");
    if (!token) {
      router.push("/login");
      return;
    }

    async function fetchProfile() {
      try {
        setLoading(true);
        setError("");
        const response = await fetch(`${apiBase}/profile`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401) {
          window.localStorage.removeItem("repiq_token");
          router.push("/login");
          return;
        }

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error || "Could not load profile.");
        }

        setProfile(await response.json());
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    fetchProfile();
  }, [router]);

  function handleLogout() {
    window.localStorage.removeItem("repiq_token");
    router.push("/");
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">RepIQ</p>
          <h1>Your profile</h1>
        </div>
      </header>

      <main>
        {loading ? (
          <div className="empty">Loading profile…</div>
        ) : error ? (
          <div className="error-state">{error}</div>
        ) : profile ? (
          <section className="screen">
            <section className="panel">
              <div className="section-head">
                <div>
                  <p className="eyebrow">Account</p>
                  <h2>{profile.name}</h2>
                </div>
              </div>
              <div className="form-stack">
                <label>
                  Email
                  <input type="email" value={profile.email} readOnly />
                </label>
                <label>
                  Member since
                  <input type="text" value={new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(profile.created_at))} readOnly />
                </label>
              </div>
            </section>

            <section className="panel">
              <button className="primary-action full" type="button" onClick={handleLogout}>
                Log out
              </button>
              <Link className="text-button" href="/">
                Back to home
              </Link>
            </section>
          </section>
        ) : (
          <section className="screen">
            <div className="empty">No profile information available.</div>
            <Link className="text-button" href="/login">
              Sign in
            </Link>
          </section>
        )}
      </main>
    </div>
  );
}
