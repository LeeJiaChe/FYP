"use client";

import { AlertCircle, ArrowRight, Bus, Info, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { GoogleStudentButton } from "@/features/identity/ui";

export default function LoginForm({ demoMode }: { demoMode: boolean }) {
  const [emailOrStudentId, setEmailOrStudentId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailOrStudentId, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Login failed");
        return;
      }
      window.location.href =
        data.user.role === "ADMIN" ? "/admin" : data.user.role === "DRIVER" ? "/driver" : "/student";
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function quickFill(userEmail: string, demoPassword = "password123") {
    setEmailOrStudentId(userEmail);
    setPassword(demoPassword);
    document.getElementById("login-identity")?.focus();
    setError(null);
  }

  return (
    <main id="main-content" className="auth-shell">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <Link
            href="/"
            aria-label="Campus Shuttle home"
            className="group inline-flex items-center space-x-3"
          >
            <div className="auth-logo">
              <Bus className="h-6 w-6 text-white" />
            </div>
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight">Welcome back</h1>
          <p>Campus Shuttle</p>
        </div>
        <div className="auth-panel">
          <section className="space-y-3" aria-labelledby="student-sign-in-heading">
            <h2 id="student-sign-in-heading">Student sign-in</h2>
            <p>Use your @student.tarc.edu.my Google account.</p>
            <GoogleStudentButton />
            <Link className="auth-link" href="/register">
              New here? Register with Google <ArrowRight size={16} aria-hidden />
            </Link>
          </section>
          <details className="staff-entry" open={demoMode}>
            <summary>{demoMode ? "Staff and demo access" : "Driver and admin sign-in"}</summary>
            {error && (
              <div
                className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-identity" className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" />
                  <input
                    id="login-identity"
                    autoComplete="username"
                    type="text"
                    required
                    placeholder="staff@tarumt.edu.my"
                    value={emailOrStudentId}
                    onChange={(event) => setEmailOrStudentId(event.target.value)}
                    className="input-field pl-10!"
                  />
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="login-password" className="text-xs font-semibold text-slate-300">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-blue-400 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" />
                  <input
                    id="login-password"
                    autoComplete="current-password"
                    type="password"
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="input-field pl-10!"
                  />
                </div>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? "Signing in…" : "Sign in"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {demoMode && (
              <div className="space-y-2 border-t border-slate-800/80 pt-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                  <Info className="h-3.5 w-3.5 text-blue-400" /> Demo Quick Login Accounts
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => quickFill("student1@student.tarc.edu.my")}
                    className="btn-secondary min-h-10 px-2 text-[11px]"
                  >
                    Student 1
                  </button>
                  <button
                    type="button"
                    onClick={() => quickFill("driver1@tarumt.edu.my")}
                    className="btn-secondary min-h-10 px-2 text-[11px]"
                  >
                    Driver 1
                  </button>
                  <button
                    type="button"
                    onClick={() => quickFill("admin1@admin.tarc.edu.my", "admin1")}
                    className="btn-secondary min-h-10 px-2 text-[11px]"
                  >
                    Admin Staff
                  </button>
                </div>
                <label className="block" htmlFor="demo-rider">
                  Explore student scenarios
                </label>
                <select
                  id="demo-rider"
                  className="input-field"
                  value=""
                  onChange={(event) => {
                    if (event.target.value)
                      quickFill("student" + event.target.value + "@student.tarc.edu.my");
                  }}
                >
                  <option value="">Choose a demo account</option>
                  <option value="6">Student 6 · New rider</option>
                  <option value="1">Student 1 · Reserved seat and history</option>
                  <option value="2">Student 2 · Credit recovery</option>
                  <option value="3">Student 3 · Standing request</option>
                  <option value="4">Student 4 · Full route reservation</option>
                  <option value="5">Student 5 · Waiting for a seat</option>
                  <option value="10">Student 10 · Boarding soon</option>
                </select>
              </div>
            )}
          </details>
        </div>
        <Link className="auth-link" href="/stop-display">
          View stop display <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
    </main>
  );
}
