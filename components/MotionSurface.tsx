"use client";

import type { ReactNode } from "react";

export default function MotionSurface({ motionKey, children, disabled = false }: {
  motionKey: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return <div key={motionKey} className={disabled ? undefined : "portal-view-transition"}>{children}</div>;
}
