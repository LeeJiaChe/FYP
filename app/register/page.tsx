import { Bus } from "lucide-react";
import Link from "next/link";

import { GoogleStudentButton } from "@/features/identity/ui";

export default function RegisterPage() {
  return (
    <main id="main-content" className="auth-shell">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <Link href="/" aria-label="Campus Shuttle home" className="group inline-flex items-center space-x-3">
            <div className="auth-logo">
              <Bus className="h-6 w-6 text-white" />
            </div>
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight">Student registration</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Use your @student.tarc.edu.my account.
          </p>
        </div>
        <div className="auth-panel">
          <GoogleStudentButton />
          <div className="auth-note">
            After Google verifies your account,
            you will enter your Student ID once to complete your profile.
          </div>
        </div>
        <p className="text-center text-xs text-slate-400">
          Already registered? <Link href="/login" className="font-semibold text-blue-400 hover:underline">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
