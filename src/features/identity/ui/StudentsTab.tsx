"use client";

import { Search, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { formatMytDateTime } from "@/shared/time/operational-time";

type StudentRow = { id: string; name: string; studentId: string | null; disabledAt: string | null; creditScore: number };
type Stop = { stopName: string; plannedDeparture?: string };
type StudentDetails = StudentRow & {
  nextRecoveryAt: string | null; reservationEligible: boolean;
  bookings: { id: string; status: string; outcomeReason: string | null; boardingTripStop: Stop; dropOffTripStop: Stop; tripSeat: { seatNumber: number } }[];
  walkInJourneys: { id: string; status: string; boardedAt: string; outcomeReason: string | null; boardingTripStop: Stop; dropOffTripStop: Stop }[];
  penalties: { id: string; reason: string; status: string; creditPointsDeducted: number; createdAt: string; appeal: { status: string; reason: string; adminComment: string | null } | null }[];
  creditAdjustments: { id: string; reason: string; points: number; balance: number; occurredAt: string }[];
  studentStatusHistory: { id: string; active: boolean; reason: string; createdAt: string; actor: { name: string } }[];
};

type Review = { kind: "status"; active: boolean } | { kind: "penalty"; penaltyId: string; description: string };
async function read<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? "Request failed. Try again.");
  return data;
}
const humanize = (value: string) => value.replaceAll("_", " ").toLowerCase();

export function StudentsTab() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ students: StudentRow[]; hasNextPage: boolean } | null>(null);
  const [listError, setListError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState<StudentDetails | null>(null);
  const [detailError, setDetailError] = useState("");
  const [revision, setRevision] = useState(0);
  const [review, setReview] = useState<Review | null>(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    const params = new URLSearchParams({ q: query, page: String(page) });
    void read<{ students: StudentRow[]; hasNextPage: boolean }>(`/api/admin/students?${params}`, { signal: request.signal })
      .then((value) => { if (!request.signal.aborted) { setResult(value); setListError(""); } })
      .catch((error: Error) => { if (!request.signal.aborted) setListError(error.message); });
    return () => request.abort();
  }, [query, page, revision]);

  useEffect(() => {
    if (!selected) return;
    const request = new AbortController();
    void read<StudentDetails>(`/api/admin/students/${selected}`, { signal: request.signal })
      .then((value) => { if (!request.signal.aborted) { setDetails(value); setDetailError(""); } })
      .catch((error: Error) => { if (!request.signal.aborted) setDetailError(error.message); });
    return () => request.abort();
  }, [selected, revision]);

  function openReview(next: Review) { setReview(next); setReason(""); setActionError(""); setSaved(""); }

  async function submitReview(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || !review || busy) return;
    setBusy(true);
    try {
      const status = review.kind === "status";
      await read(status ? `/api/admin/students/${selected}/status` : `/api/penalties/${review.penaltyId}/correction`, {
        method: status ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, ...(status && { active: review.active }) }),
      });
      setReview(null);
      setSaved(status ? "Student account status updated." : "Penalty corrected and credit reconciled.");
      setRevision((value) => value + 1);
    } catch (error) { setActionError(error instanceof Error ? error.message : "Could not apply change."); }
    finally { setBusy(false); }
  }

  return <section className="student-admin" aria-labelledby="student-admin-heading">
    <header><h1 className="section-title" id="student-admin-heading">Students</h1><p>Review reservations, account status and passenger credit.</p></header>
    <div className="student-admin-layout">
      <section className="student-admin-directory" aria-label="Student directory">
        <form onSubmit={(event) => { event.preventDefault(); if (query !== search.trim() || page !== 1) setResult(null); setQuery(search.trim()); setPage(1); }}>
          <label htmlFor="student-admin-search">Name or Student ID</label>
          <div><input className="input-field" id="student-admin-search" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} />
          <button type="submit" className="btn-primary"><Search size={16} aria-hidden /> Search</button></div>
        </form>
        {listError ? <p role="alert">{listError} <button type="button" onClick={() => setRevision((value) => value + 1)}>Retry</button></p> : !result ? <p role="status">Loading students…</p> : result.students.length ? <ul>
          {result.students.map((student) => <li key={student.id}><button type="button" aria-pressed={selected === student.id} onClick={() => {
            if (selected !== student.id) { setDetails(null); setDetailError(""); setSaved(""); setSelected(student.id); }
          }}><strong>{student.name}</strong><small>{student.studentId ?? "No Student ID"} · {student.disabledAt ? "Suspended" : "Active"}</small><span>{student.creditScore}</span></button></li>)}
        </ul> : <p>No matching students.</p>}
        <div className="student-admin-pages"><button type="button" className="btn-ghost" disabled={page === 1} onClick={() => { setResult(null); setPage(page - 1); }}>Previous</button>
          <span>Page {page}</span><button type="button" className="btn-ghost" disabled={!result?.hasNextPage} onClick={() => { setResult(null); setPage(page + 1); }}>Next</button></div>
      </section>
      <section className="student-admin-record" aria-label="Selected student">
        {detailError ? <p role="alert">{detailError}</p> : !details ? <p role="status"><UserRound size={18} aria-hidden /> {selected ? "Loading student record…" : "Select a student to view their record."}</p> : <>
          <header><div><h2>{details.name}</h2><p>{details.studentId ?? "No Student ID"} · {details.disabledAt ? "Suspended" : "Active"}</p></div>
            <button type="button" className="btn-secondary" onClick={() => openReview({ kind: "status", active: Boolean(details.disabledAt) })}>{details.disabledAt ? "Reactivate account" : "Suspend account"}</button></header>
          {saved && <p role="status">{saved}</p>}
          <p><strong>{details.creditScore} / 100</strong> · {details.reservationEligible ? "Eligible to reserve" : "Reservation restricted"}</p>
          {details.nextRecoveryAt && <p>Next credit recovery {formatMytDateTime(details.nextRecoveryAt)} MYT</p>}
          <details open><summary>Recent journeys</summary>
            {!details.bookings.length && !details.walkInJourneys.length && <p>No journeys recorded.</p>}
            {[...details.bookings.map((booking) => ({...booking, when: booking.boardingTripStop.plannedDeparture, mode: `Seat ${booking.tripSeat.seatNumber}` })),
              ...details.walkInJourneys.map((journey) => ({ ...journey, when: journey.boardedAt, mode: "Standing" }))].sort((a, b) => (b.when ?? "").localeCompare(a.when ?? "")).map((journey) =>
              <article key={journey.id}><strong>{journey.boardingTripStop.stopName} → {journey.dropOffTripStop.stopName}</strong><p>{journey.when && `${formatMytDateTime(journey.when)} MYT · `}{journey.mode} · {humanize(journey.status)}{journey.outcomeReason && ` · ${humanize(journey.outcomeReason)}`}</p></article>)}
          </details>
          <details><summary>Credit history</summary>{details.creditAdjustments.length ? details.creditAdjustments.map((entry) => <article key={entry.id}><strong>{entry.points > 0 ? "+" : ""}{entry.points} · {entry.balance} balance</strong><p>{humanize(entry.reason)} · {formatMytDateTime(entry.occurredAt)} MYT</p></article>) : <p>No credit adjustments recorded.</p>}</details>
          <details open><summary>Penalties and appeals</summary>{details.penalties.length ? details.penalties.map((penalty) => <article key={penalty.id}>
            <strong>{penalty.reason}</strong><p>{penalty.creditPointsDeducted} points · {humanize(penalty.status)} · {formatMytDateTime(penalty.createdAt)} MYT</p>
            {penalty.appeal && <p>Appeal {humanize(penalty.appeal.status)} · {penalty.appeal.reason}{penalty.appeal.adminComment && ` · ${penalty.appeal.adminComment}`}</p>}
            {penalty.status !== "OVERTURNED" && <button type="button" className="btn-ghost" onClick={() => openReview({ kind: "penalty", penaltyId: penalty.id, description: penalty.reason })}>Correct penalty</button>}
          </article>) : <p>No penalties recorded.</p>}</details>
          <details><summary>Account status history</summary>{details.studentStatusHistory.length ? details.studentStatusHistory.map((entry) => <article key={entry.id}><strong>{entry.active ? "Reactivated" : "Suspended"}</strong><p>{entry.reason} · {entry.actor.name} · {formatMytDateTime(entry.createdAt)} MYT</p></article>) : <p>No account status changes recorded.</p>}</details>
        </>}
      </section>
    </div>
    <Modal isOpen={review !== null} title={review?.kind === "penalty" ? "Correct a penalty" : review?.active ? "Reactivate student" : "Suspend student"} onClose={() => { if (!busy) setReview(null); }}>
      {review && <form className="admin-form" onSubmit={submitReview}>
        <p>{review.kind === "penalty" ? `${review.description}. This records a correction and restores eligible credit once.` : review.active ? "The student can sign in again. Account history remains available." : "This revokes current sessions. Existing journeys and history are retained."}</p>
        <label>Reason<textarea className="input-field" required minLength={review.kind === "penalty" ? 10 : 3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        {actionError && <p role="alert">{actionError}</p>}
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Confirm change"}</button>
      </form>}
    </Modal>
  </section>;
}
