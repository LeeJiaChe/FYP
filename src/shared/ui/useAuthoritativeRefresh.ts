"use client";

import { useEffect, useEffectEvent } from "react";

export function useAuthoritativeRefresh(callback: () => void, intervalMs: number, enabled = true) {
  const refresh = useEffectEvent(callback);
  useEffect(() => {
    if (!enabled) return;
    const run = () => { if (!document.hidden) refresh(); };
    const timer = window.setInterval(run, intervalMs);
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [enabled, intervalMs]);
}
