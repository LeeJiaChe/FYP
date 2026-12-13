"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Check, Clock, Copy, QrCode, RefreshCw } from "lucide-react";
import Modal from "@/components/Modal";

export interface DynamicPassDescriptor {
  endpoint: string;
  recordId: string;
  requestBody?: unknown;
  title: string;
  purpose: "Reserved Boarding" | "Walk-in Boarding" | "Alighting";
  routeName: string;
  journey?: string;
  seatNumber?: number | null;
  warning?: string;
}

interface DynamicQRModalProps {
  pass: DynamicPassDescriptor;
  demoMode: boolean;
  onClose: () => void;
}

export default function DynamicQRModal({ pass, demoMode, onClose }: DynamicQRModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [demoToken, setDemoToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchQRToken = useCallback(
    async function fetchQRToken() {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(pass.endpoint, {
          method: "POST",
          ...(pass.requestBody === undefined
            ? {}
            : {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(pass.requestBody),
              }),
        });
        const data = await response.json();
        if (!response.ok) {
          setError(
            typeof data.error === "string" ? data.error : data.error?.message || "Failed to issue pass",
          );
          return;
        }
        setQrDataUrl(data.qrDataUrl);
        setDemoToken(demoMode ? data.token : null);
        setCopied(false);
        setTimeLeft(data.expiresInSeconds ?? 60);
      } catch {
        setError("Network error issuing the pass");
      } finally {
        setLoading(false);
      }
    },
    [demoMode, pass.endpoint, pass.requestBody],
  );

  useEffect(() => {
    const initialFetch = window.setTimeout(() => void fetchQRToken(), 0);
    const autoRefresh = window.setInterval(() => void fetchQRToken(), 45_000);
    const timer = window.setInterval(() => setTimeLeft((previous) => Math.max(previous - 1, 0)), 1_000);
    return () => {
      window.clearInterval(autoRefresh);
      window.clearInterval(timer);
      window.clearTimeout(initialFetch);
    };
  }, [fetchQRToken]);

  async function copyDemoToken() {
    if (!demoToken) return;
    try {
      await navigator.clipboard.writeText(demoToken);
      setCopied(true);
    } catch {
      setError("Clipboard access was unavailable. Use camera scanning instead.");
    }
  }

  const isExit = pass.purpose === "Alighting";
  const isWalkIn = pass.purpose === "Walk-in Boarding";

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={pass.title}
      description={
        isExit
          ? "Show this pass if the driver requests an exit scan at your destination."
          : "Present this pass to the driver when boarding."
      }
      maxWidth="md"
    >
      <div className="wallet" data-purpose={isExit ? "exit" : isWalkIn ? "standing" : "reserved"}>
        <header>
          <div>
            <QrCode aria-hidden size={22} />
            <b>{pass.purpose}</b>
            <strong>
              {pass.seatNumber ? "Seat " + pass.seatNumber : isWalkIn ? "Standing request" : "Exit"}
            </strong>
          </div>
          <h3>{pass.journey ?? pass.routeName}</h3>
          {pass.journey && <p>{pass.routeName}</p>}
          {pass.warning && (
            <p role="note">
              <b>Boarding not guaranteed</b> · {pass.warning}
            </p>
          )}
        </header>
        <div className="pass-qr-area">
          {loading ? (
            <div className="pass-qr-placeholder">
              <RefreshCw aria-hidden className="size-7 animate-spin" />
              <span>Issuing secure pass…</span>
            </div>
          ) : error === "Passenger boarding stop is not currently boardable" ? (
            <div className="pass-pending" role="status">
              <Clock size={30} aria-hidden />
              <strong>Boarding is closed at your stop</strong>
              <p>
                The QR code is available only while the driver is boarding at your pickup. This pass checks
                again automatically.
              </p>
              <button type="button" className="btn-secondary" onClick={() => void fetchQRToken()}>
                Check again
              </button>
            </div>
          ) : error ? (
            <div className="pass-qr-error" role="alert">
              <p>{error}</p>
              <button onClick={() => void fetchQRToken()} className="btn-danger">
                Retry
              </button>
            </div>
          ) : timeLeft === 0 ? (
            <p role="alert">
              Code expired.{" "}
              <button className="btn-secondary" onClick={() => void fetchQRToken()}>
                Refresh now
              </button>
            </p>
          ) : qrDataUrl ? (
            <div className="pass-qr">
              <Image
                unoptimized
                width={240}
                height={240}
                src={qrDataUrl}
                alt={`${pass.purpose} QR code`}
                className="size-60"
              />
            </div>
          ) : null}
          {!loading && !error && timeLeft > 0 && (
            <div className="pass-expiry">
              <Clock aria-hidden className="size-4" />
              <span>Expires in</span>
              <strong className="tabular-nums">{timeLeft}s</strong>
              <button onClick={() => void fetchQRToken()} disabled={loading}>
                Refresh now
              </button>
            </div>
          )}
          {!loading && !error && timeLeft > 0 && demoMode && demoToken && (
            <div className="demo-token">
              <p>Demo only · Use the camera for normal boarding.</p>
              <button type="button" onClick={() => void copyDemoToken()} className="btn-ghost">
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? "Demo token copied" : "Copy demo token"}
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
