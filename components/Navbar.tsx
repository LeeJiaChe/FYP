"use client";

import { useAuthoritativeRefresh } from "@/shared/ui/useAuthoritativeRefresh";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import Modal from "./Modal";
import {
  AlertTriangle,
  Bell,
  BusFront,
  CheckCircle2,
  ChevronDown,
  MessageSquare,
  Info,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  Sun,
} from "lucide-react";
import { useTheme } from "@/lib/theme";
import { formatMytDate, formatMytTime } from "@/shared/time/operational-time";

interface User {
  id: string;
  name: string;
  email: string;
  role: "STUDENT" | "DRIVER" | "ADMIN";
  studentId?: string | null;
  creditScore?: number;
  isBookingRestricted?: boolean;
}

interface NotificationItem {
  id: string;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  contextPath?: string | null;
}

export default function Navbar({ initialUser }: { initialUser?: User | null }) {
  const [user, setUser] = useState<User | null>(initialUser || null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [inboxCursor, setInboxCursor] = useState<string | null>(null);
  const [inboxPage, setInboxPage] = useState<string | null>(null);
  const [inboxFailed, setInboxFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const [mobileInbox, setMobileInbox] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!initialUser) void fetchUser();
    void fetchNotifications();
  }, [initialUser]);

  useAuthoritativeRefresh(() => void fetchNotifications(inboxPage), 12_000, Boolean(user));

  useEffect(() => {
    function closeMenus(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof MouseEvent) {
        const target = event.target as Node;
        // The portalled sheet handles its own backdrop and close button. Removing
        // it during mousedown would let the browser move focus under the sheet.
        if (
          document.getElementById("notification-menu")?.closest('[role="dialog"]') ||
          notifRef.current?.contains(target) ||
          userRef.current?.contains(target)
        )
          return;
      }
      setShowNotifications(false);
      setShowUserMenu(false);
    }
    document.addEventListener("mousedown", closeMenus);
    document.addEventListener("keydown", closeMenus);
    return () => {
      document.removeEventListener("mousedown", closeMenus);
      document.removeEventListener("keydown", closeMenus);
    };
  }, []);

  async function fetchUser() {
    try {
      const response = await fetch("/api/auth/me");
      setUser(response.ok ? (await response.json()).user : null);
    } catch {
      setUser(null);
    }
  }

  async function fetchNotifications(cursor: string | null = null) {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    try {
      const response = await fetch(`/api/notifications/mine${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Inbox unavailable");
      const data = await response.json();
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
      setInboxCursor(data.nextCursor ?? null);
      setInboxPage(cursor);
      setInboxFailed(false);
    } catch {
      setInboxFailed(true);
    }
  }

  async function openNotification(item: NotificationItem) {
    const id = item.id;
    const response = await fetch(`/api/notifications/${id}/read`, { method: "PATCH" }).catch(() => null);
    if (!response?.ok) setInboxFailed(true);
    if (item.contextPath?.startsWith("/") && !item.contextPath.startsWith("//")) {
      window.location.href = item.contextPath;
      return;
    }
    void fetchNotifications();
  }

  async function markAllRead() {
    const response = await fetch("/api/notifications/read-all", { method: "PATCH" }).catch(() => null);
    if (!response?.ok) {
      setInboxFailed(true);
      return;
    }
    void fetchNotifications();
  }

  async function handleLogout() {
    setLoading(true);
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  function notificationIcon(type: string) {
    if (type.includes("CONFIRMED") || type.includes("PROMOTED"))
      return <CheckCircle2 aria-hidden className="size-4 text-emerald-600" />;
    if (type.includes("PENALTY") || type.includes("NO_SHOW") || type.includes("CANCELLED"))
      return <AlertTriangle aria-hidden className="size-4 text-red-600" />;
    if (type.includes("APPEAL")) return <MessageSquare aria-hidden className="size-4 text-amber-600" />;
    return <Info aria-hidden className="size-4 text-blue-600" />;
  }

  const inbox = (
    <section
      id="notification-menu"
      aria-label="Notifications"
      className="absolute right-0 top-full mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-menu)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div>
          {!mobileInbox && <h2 className="text-sm font-bold">Notifications</h2>}
          <p className="text-xs text-[var(--text-muted)]">
            {unreadCount ? `${unreadCount} unread` : "All caught up"}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="px-2 py-2 text-xs font-semibold text-[var(--brand)]"
            >
              Mark all read
            </button>
          )}
          <button
            type="button"
            aria-label="Refresh notifications"
            onClick={() => void fetchNotifications(inboxPage)}
            className="grid size-9 place-items-center rounded-lg hover:bg-[var(--surface-subtle)]"
          >
            <RefreshCw aria-hidden className="size-4" />
          </button>
        </div>
      </div>
      <div className="inbox-list max-h-[22rem] overflow-y-auto p-2">
        {inboxFailed && (
          <p role="alert" className="px-3 py-2 text-xs">
            Inbox unavailable. Try refreshing.
          </p>
        )}
        {notifications.length === 0 && !inboxFailed ? (
          <p className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
            No notifications yet. Journey updates and service alerts will appear here.
          </p>
        ) : (
          notifications.map((item) => (
            <button
              key={item.id}
              data-unread={!item.isRead}
              type="button"
              onClick={() => void openNotification(item)}
              className={`flex w-full gap-3 rounded-[10px] px-3 py-3 text-left transition-colors hover:bg-[var(--surface-subtle)] ${item.isRead ? "" : "bg-[var(--brand-subtle)]"}`}
            >
              <span className="mt-0.5">{notificationIcon(item.type)}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-start justify-between gap-3">
                  <span className="text-[0.68rem] font-medium text-[var(--text-secondary)]">
                    {!item.isRead && <span className="sr-only">Unread </span>}
                    {item.type.replace(/_/g, " ").toLowerCase()}
                  </span>
                  <time className="shrink-0 text-[0.68rem] text-[var(--text-muted)]">
                    {formatMytDate(item.createdAt, { day: "numeric", month: "short" })} ·{" "}
                    {formatMytTime(item.createdAt)}
                  </time>
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.message}
                </span>
                {item.contextPath && <small>View details →</small>}
              </span>
            </button>
          ))
        )}
        {(inboxPage || inboxCursor) && (
          <div className="flex justify-between gap-3 px-3 py-2">
            <button
              type="button"
              className="btn-ghost"
              disabled={!inboxPage}
              onClick={() => void fetchNotifications()}
            >
              Newest
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={!inboxCursor}
              onClick={() => void fetchNotifications(inboxCursor)}
            >
              Older
            </button>
          </div>
        )}
      </div>
    </section>
  );

  const homeHref =
    user?.role === "ADMIN" ? "/admin" : user?.role === "DRIVER" ? "/driver" : user ? "/student" : "/";

  return (
    <header className="nav-glass sticky top-0 z-50">
      <div className="nav-inner mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href={homeHref}
          className="nav-brand group flex min-w-0 items-center gap-3"
          aria-label="Campus Shuttle home"
        >
          <span className="nav-brand-mark grid size-9 shrink-0 place-items-center rounded-[9px] bg-[var(--institutional)] text-white">
            <BusFront aria-hidden className="size-5" strokeWidth={1.8} />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold tracking-[-0.01em] text-[var(--text)] sm:text-base">
              Campus Shuttle
            </span>
            <span className="hidden text-[0.68rem] font-medium text-[var(--text-muted)] sm:block">
              {user?.role === "ADMIN" ? "Operations" : user?.role === "DRIVER" ? "Driver" : null}
            </span>
          </span>
        </Link>

        <div className="nav-utilities flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="nav-utility-button nav-theme-toggle grid size-10 place-items-center rounded-[9px] border border-[var(--border)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
            aria-label={`Switch to ${theme === "light" ? "Dark" : "Light"} Mode`}
            title={`Current theme: ${theme === "light" ? "Light" : "Dark"}`}
          >
            {theme === "light" ? (
              <Moon aria-hidden className="size-[18px]" />
            ) : (
              <Sun aria-hidden className="size-[18px]" />
            )}
          </button>

          {user ? (
            <>
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.focus();
                    setMobileInbox(window.matchMedia("(max-width: 767px)").matches);
                    setShowNotifications((value) => !value);
                    setShowUserMenu(false);
                  }}
                  aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                  aria-expanded={showNotifications}
                  aria-controls="notification-menu"
                  className="nav-utility-button nav-notifications relative grid size-10 place-items-center rounded-[9px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                >
                  <Bell aria-hidden className="size-5" />
                  {unreadCount > 0 && (
                    <span className="notification-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
                  )}
                </button>
                {showNotifications &&
                  (mobileInbox
                    ? createPortal(
                        <Modal isOpen title="Notifications" onClose={() => setShowNotifications(false)}>
                          {inbox}
                        </Modal>,
                        document.body,
                      )
                    : inbox)}
              </div>

              <div ref={userRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu((value) => !value);
                    setShowNotifications(false);
                  }}
                  aria-label="Open user menu"
                  aria-expanded={showUserMenu}
                  aria-controls="user-menu"
                  className="nav-account-button flex h-10 items-center gap-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-2 sm:px-3"
                >
                  <span className="grid size-7 place-items-center rounded-[7px] bg-[var(--surface-3)] text-xs font-semibold text-[var(--text-secondary)]">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden max-w-24 truncate text-xs font-medium sm:block">
                    {user.name.split(" ")[0]}
                  </span>
                  <ChevronDown aria-hidden className="size-3.5 text-[var(--text-muted)]" />
                </button>
                {showUserMenu && (
                  <div
                    id="user-menu"
                    className="absolute right-0 top-full mt-2 w-56 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-2 shadow-[var(--shadow-menu)]"
                  >
                    <div className="border-b border-[var(--border)] px-3 py-2.5">
                      <p className="truncate text-sm font-bold">{user.name}</p>
                      <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
                    </div>
                    <Link
                      href="/settings"
                      onClick={() => setShowUserMenu(false)}
                      className="mt-1 flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                    >
                      <Settings aria-hidden className="size-4" /> Account settings
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={loading}
                      className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-subtle)]"
                    >
                      <LogOut aria-hidden className="size-4" />
                      {loading ? "Signing out…" : "Sign out"}
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login" className="btn-ghost">
                Sign in
              </Link>
              <Link href="/register" className="btn-primary">
                Register
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
