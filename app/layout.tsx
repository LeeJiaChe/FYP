import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import localFont from "next/font/local";
import "./globals.css";
import "./product-experience.css";
import "./campus.css";
import "./passenger.css";
import "./operations.css";
import { ThemeProvider, type ThemeId } from "@/lib/theme";
import { Toaster } from "react-hot-toast";

const sans = localFont({ src: "./fonts/dm-sans.woff2", weight: "100 1000", display: "swap" });

export const metadata: Metadata = {
  title: "Campus Shuttle",
  description:
    "Journey reservation, QR boarding validation, fleet operations and simulated GPS tracking prototype",
  formatDetection: {
    telephone: false,
  },
};

export async function generateViewport(): Promise<Viewport> {
  const cookieStore = await cookies();
  const isDark = cookieStore.get("fyp-theme")?.value === "dark";
  return {
    themeColor: isDark ? "#091f23" : "#f3f7f5",
    width: "device-width",
    initialScale: 1,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const savedTheme = cookieStore.get("fyp-theme")?.value;
  const initialTheme: ThemeId = savedTheme === "dark" ? "dark" : "light";

  return (
    <html
      lang="en"
      className={`h-full theme-${initialTheme}`}
      data-theme={initialTheme}
    >
      <body className={`${sans.className} min-h-full flex flex-col antialiased`}>
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <ThemeProvider initialTheme={initialTheme}>
          {children}
          <Toaster
            position="top-center"
            toastOptions={{
              style: {
                background: "var(--bg-card)",
                color: "var(--text-primary)",
                border: "1px solid var(--border)",
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
