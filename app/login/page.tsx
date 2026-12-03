"use client";

import { BackButton } from "@/components/BackButton";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { AuthFrame } from "@/components/auth/AuthFrame";
import "@/components/auth/auth.css";
import { SchoolScenes } from "./SchoolScenes";
import styles from "./login.module.css";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Staff & user sign in with email + password via backend API (/api/auth/login).
export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("registered") === "1") {
      setNotice("Account created successfully! Please sign in.");
    }
  }, []);

  function getEmailError(val: string): string | null {
    const trimmed = val.trim();
    if (!trimmed) return "Please enter your email address.";
    if (!EMAIL_REGEX.test(trimmed)) return "Please enter a valid email address.";
    return null;
  }

  function getPasswordError(val: string): string | null {
    if (!val) return "Please enter your password.";
    return null;
  }

  const emailError = touched.email || submitted ? getEmailError(email) : null;
  const passwordError = touched.password || submitted ? getPasswordError(password) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setSubmitted(true);
    setError(null);
    setNotice(null);

    const eErr = getEmailError(email);
    const pErr = getPasswordError(password);
    if (eErr || pErr) {
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Sign in failed. Please check your credentials.");
        return;
      }

      router.replace(data.redirectTo || "/today");
      router.refresh();
    } catch {
      setError("Unable to reach the authentication server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthFrame active="login">
      <main className={styles.main}>
        <section className={styles.account} aria-labelledby="signin-title">
          <div className={styles.accountHeading}>
            <p className={styles.portalLabel}>School Transport Portal</p>
            <div className="page-title-row">
              <BackButton />
              <h1 id="signin-title">Welcome back.</h1>
            </div>
            <p>Sign in with your portal credentials.</p>
          </div>

          {notice && (
            <div className="auth-alert success" role="status" style={{ marginBottom: 16 }}>
              <span aria-hidden="true">✓</span>
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="auth-alert error" role="alert" style={{ marginBottom: 16 }}>
              <span aria-hidden="true">✕</span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={submit} className="auth-form" noValidate>
            <div className="auth-field">
              <label className="auth-label" htmlFor="login-email">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                name="email"
                className={`auth-input${emailError ? " has-error" : ""}`}
                placeholder="Enter your email address"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                autoComplete="email"
                disabled={loading}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? "login-email-error" : undefined}
                required
              />
              {emailError && (
                <p id="login-email-error" className="auth-field-error" role="alert">
                  <span aria-hidden="true">✕</span>
                  <span>{emailError}</span>
                </p>
              )}
            </div>

            <PasswordInput
              id="login-password"
              name="password"
              label="Password"
              placeholder="Enter your password"
              value={password}
              onChange={(val) => {
                setPassword(val);
                if (error) setError(null);
              }}
              onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
              autoComplete="current-password"
              disabled={loading}
              error={passwordError}
            />

            <button className={`auth-submit-btn ${styles.submit}`} type="submit" disabled={loading}>
              {loading ? "Signing In..." : "Sign In"}
              {!loading && <span aria-hidden="true">→</span>}
            </button>
          </form>

        </section>
        <SchoolScenes />
      </main>
    </AuthFrame>
  );
}
