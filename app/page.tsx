import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight, BusFront, Monitor } from "lucide-react";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user?.role === "ADMIN") redirect("/admin");
  if (user?.role === "DRIVER") redirect("/driver");
  if (user?.role === "STUDENT") redirect("/student");

  return (
    <main id="main-content" className="welcome">
      <header>
        <b>
          <BusFront aria-hidden /> Campus Shuttle
        </b>
        <Link href="/stop-display">
          <Monitor size={18} aria-hidden /> Stop display
        </Link>
      </header>
      <div className="campus-art" />
      <section>
        <h1>Where are you headed?</h1>
        <p>Check departures, reserve a seat and keep your boarding pass handy.</p>
        <Link href="/login" className="btn-primary">
          Sign in <ArrowRight size={18} aria-hidden />
        </Link>
        <Link href="/register" className="btn-secondary">
          Create student account
        </Link>
      </section>
      <small>Campus Shuttle prototype · Simulated GPS</small>
    </main>
  );
}
