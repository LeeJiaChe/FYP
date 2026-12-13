"use client";

import Link from "next/link";
import { useTheme } from "@/lib/theme";
import { ChevronRight, Settings, Moon, LogOut, CheckCircle2, AlertCircle } from "lucide-react";
import { productPolicy } from "@/shared/config/policies";
import { useOperationalClock } from "@/shared/ui/useOperationalClock";
import { formatMytDate, formatMytDateTime } from "@/shared/time/operational-time";

interface PenaltiesTabProps {
  user?: any;
  penalties: any[];
  credit?: {
    score: number;
    nextRecoveryAt: string | null;
    history: { id: string; reason: string; points: number; balance: number; occurredAt: string }[];
  } | null;
  onOpenAppealModal: (penalty: any) => void;
}

export default function PenaltiesTab({ user, penalties, credit, onOpenAppealModal }: PenaltiesTabProps) {
  const currentCreditScore = credit?.score ?? user?.creditScore ?? 100;
  const { theme, toggleTheme } = useTheme();
  const now = useOperationalClock();

  return (
    <div className="account-view animate-fade-in">
      <header className="passenger-profile">
        <span>{user?.name?.charAt(0)}</span>
        <div>
          <h1>{user?.name}</h1>
          <p>{user?.studentId}</p>
          <p>{user?.email}</p>
        </div>
      </header>
      <div className="personal-actions">
        <Link href="/settings">
          <Settings size={18} aria-hidden /> Account settings <ChevronRight size={17} aria-hidden />
        </Link>
        <button onClick={toggleTheme}>
          <Moon size={18} aria-hidden />
          Dark mode <b>{theme === "dark" ? "On" : "Off"}</b>
        </button>
      </div>
      <section
        className="balance"
        data-restricted={currentCreditScore < productPolicy.bookingRestrictionBelowCredit}
      >
        <div>
          <h2>Passenger credit</h2>
          <p>
            {currentCreditScore < productPolicy.bookingRestrictionBelowCredit
              ? "Reservations restricted"
              : "Booking available"}
          </p>
          {credit?.nextRecoveryAt && <p>Next recovery {formatMytDateTime(credit.nextRecoveryAt)} MYT</p>}
        </div>
        <strong>
          {currentCreditScore}
          <small>/{productPolicy.initialCredit}</small>
        </strong>
        <details open={currentCreditScore < productPolicy.bookingRestrictionBelowCredit}>
          <summary>How credit works</summary>
          <p>
            Missing a reserved ride costs up to {productPolicy.noShowPenaltyPoints} points. You need{" "}
            {productPolicy.bookingRestrictionBelowCredit} points to reserve. Each full penalty-free day
            restores {productPolicy.creditRecoveryPoints} points.
          </p>
        </details>
      </section>

      {credit && credit.history.length > 0 && (
        <section className="penalty-list" aria-label="Credit history">
          <header>
            <h3>Credit history</h3>
          </header>
          <ul>
            {credit.history.map((entry) => (
              <li key={entry.id}>
                {formatMytDateTime(entry.occurredAt)} MYT · {entry.reason.replaceAll("_", " ").toLowerCase()}{" "}
                · {entry.points > 0 ? "+" : ""}
                {entry.points} · balance {entry.balance}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="penalty-list" aria-labelledby="penalty-history-heading">
        <header>
          <h3 id="penalty-history-heading">Penalty history</h3>
          <span>{penalties.length}</span>
        </header>
        {penalties.length === 0 ? (
          <div className="account-empty">
            <CheckCircle2 aria-hidden />
            <strong>No penalties on record</strong>
          </div>
        ) : (
          penalties.map((p, idx) => (
            <article
              key={p.id}
              className="penalty-row animate-slide-up"
              style={{ animationDelay: `${idx * 60}ms` }}
            >
              <div className="penalty-main">
                <div className="penalty-status">
                  <span className="badge badge-red">-{p.creditPointsDeducted} pts</span>
                  <span
                    className={`badge ${p.status === "ACTIVE" ? "badge-red" : p.status === "APPEALED" ? "badge-amber" : p.status === "OVERTURNED" ? "badge-green" : ""}`}
                  >
                    {p.status.charAt(0) + p.status.slice(1).toLowerCase()}
                  </span>
                </div>
                <h4>{p.reason}</h4>
                <p className="penalty-meta">
                  {p.booking?.routeName} •{" "}
                  {p.booking?.departureTime && formatMytDate(p.booking.departureTime)}
                </p>

                {p.appeal && (
                  <div className="penalty-appeal">
                    <span>Your Appeal</span>
                    <p>&quot;{p.appeal.reason}&quot;</p>
                    {p.appeal.adminComment && (
                      <div>
                        <strong>Staff Response</strong>
                        <p>{p.appeal.adminComment}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {p.status === "ACTIVE" &&
                !p.appeal &&
                now - new Date(p.createdAt).getTime() <= productPolicy.appealWindowMs && (
                  <button onClick={() => onOpenAppealModal(p)} className="btn-secondary penalty-action">
                    <AlertCircle className="w-4 h-4" />
                    Submit Appeal
                  </button>
                )}
            </article>
          ))
        )}
      </section>
      <button
        className="btn-ghost"
        onClick={async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          window.location.href = "/login";
        }}
      >
        <LogOut size={17} aria-hidden />
        Sign out
      </button>
    </div>
  );
}
