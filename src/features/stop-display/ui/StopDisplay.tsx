"use client";

import Link from "next/link";
import { BusFront, Maximize, Minimize, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { formatMytTime } from "@/shared/time/operational-time";
import type { StopBoard } from "../domain/stop-board";
import styles from "./StopDisplay.module.css";

export default function StopDisplay() {
  const [board, setBoard] = useState<StopBoard | null>(null);
  const [stop, setStop] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1_000);
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, []);

  useEffect(() => {
    let controller: AbortController | undefined;
    async function load() {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const query = stop ? `?stopId=${encodeURIComponent(stop)}` : "";
        const response = await fetch(`/api/public/stop-board${query}`, {
          signal: request.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Stop information unavailable");
        const snapshot: StopBoard = await response.json();
        if (request.signal.aborted) return;
        setBoard(snapshot);
        setFailed(false);
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }
    void load();
    const timer = window.setInterval(load, 12_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.clearInterval(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", load);
    };
  }, [stop, refresh]);

  const currentStop = board?.stops.find(({ id }) => id === (stop || board.selected));
  const waiting = Boolean(stop && board && stop !== board.selected);
  const stale = failed || Boolean(board && now - Date.parse(board.updatedAt) > 35_000);

  return (
    <main className={styles.board} id="main-content">
      <header className={styles.top}>
        <Link href="/" className={styles.brand}>
          <BusFront size={25} aria-hidden /> Campus Shuttle
        </Link>
        <div className={styles.tools}>
          <button
            type="button"
            aria-label="Refresh departures"
            onClick={() => setRefresh((count) => count + 1)}
          >
            <RefreshCw size={18} />
          </button>
          <button
            type="button"
            aria-label={fullscreen ? "Exit full screen" : "Full screen"}
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
              else void document.documentElement.requestFullscreen?.().catch(() => undefined);
            }}
          >
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
          <time suppressHydrationWarning>
            {formatMytTime(new Date(now))} <small>MYT</small>
          </time>
        </div>
      </header>

      <section className={styles.location} aria-labelledby="stop-heading">
        <div>
          <p>Departures from</p>
          <h1 id="stop-heading">{currentStop?.name ?? "Shuttle departures"}</h1>
        </div>
        {board && board.stops.length > 0 && (
          <label>
            Select a stop
            <select value={stop || board.selected || ""} onChange={(event) => setStop(event.target.value)}>
              {board.stops.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <section aria-labelledby="services-heading" className={styles.services}>
        <div className={styles.listHead}>
          <h2 id="services-heading">Upcoming shuttles</h2>
          <p>{board ? `Updated ${formatMytTime(board.updatedAt)} MYT` : ""}</p>
        </div>
        {failed && (
          <p role="alert" className={styles.notice}>
            Service updates are unavailable. Displayed times are from the last update.
          </p>
        )}
        {(!board || waiting) && !failed && (
          <p role="status" className={styles.notice}>
            Loading departures…
          </p>
        )}
        {board && !waiting && board.services.length === 0 && (
          <p className={styles.notice}>No upcoming services at this stop.</p>
        )}
        {board &&
          !waiting &&
          board.services.map((service, index) => {
            const simulationFresh =
              !stale && service.sampledAt && now - Date.parse(service.sampledAt) <= 30_000;
            const canCountDown =
              !stale && service.estimateAt && (service.source !== "SIMULATED" || simulationFresh);
            const minutes = service.estimateAt
              ? Math.ceil((Date.parse(service.estimateAt) - now) / 60_000)
              : null;
            const capacity = stale ? null : service.capacity;
            return (
              <article className={styles.row} key={`${service.line}-${service.scheduledAt}-${index}`}>
                <div className={styles.destination}>
                  <div>
                    <span className={styles.direction}>
                      {service.line.replaceAll("_", " ")} ·{" "}
                      {service.direction === "INBOUND" ? "Toward campus" : "From campus"}
                    </span>
                    <h3>{service.destination}</h3>
                  </div>
                  <p>
                    {capacity ? (
                      <>
                        {capacity.seated} {capacity.seated === 1 ? "seat" : "seats"} · {capacity.standing}{" "}
                        standing {capacity.standing === 1 ? "place" : "places"} <small>next segment</small>
                      </>
                    ) : (
                      "Capacity unavailable"
                    )}
                  </p>
                </div>
                <div className={styles.status} data-status={stale ? "Unavailable" : service.status}>
                  <span>{stale ? "Update unavailable" : service.status}</span>
                  <small>Scheduled {formatMytTime(service.scheduledAt)}</small>
                </div>
                <div className={styles.arrival}>
                  <strong>
                    {!stale && service.status === "Boarding"
                      ? "At stop"
                      : canCountDown && minutes !== null && minutes >= 0
                        ? minutes
                          ? `${minutes} min`
                          : "Due"
                        : formatMytTime(service.scheduledAt)}
                  </strong>
                  <span>
                    {!stale && service.status === "Boarding"
                      ? "Boarding now"
                      : canCountDown && minutes !== null && minutes >= 0
                        ? simulationFresh
                          ? "Simulated estimate"
                          : "Timetable estimate"
                        : "Scheduled"}
                  </span>
                </div>
              </article>
            );
          })}
      </section>
      <footer className={styles.footer}>
        Estimates can change. Next-segment capacity is an indication for this stop.
      </footer>
    </main>
  );
}
