import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { preload } from "react-dom";
import "@fontsource-variable/inter/standard.css";
import "./globals.css";
import { ThemeScript } from "@/components/theme/theme-script";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { FocusStart } from "@/components/ui/focus-start";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  title: {
    default: "TeamSpace",
    template: "%s · TeamSpace",
  },
  description: "Командная работа в одном пространстве: задачи, обсуждения и документы.",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F8FB" },
    { media: "(prefers-color-scheme: dark)", color: "#0E121B" },
  ],
};

/** The two subsets every Russian page needs; the browser would otherwise find them after the CSS. */
const FONTS = [
  new URL("@fontsource-variable/inter/files/inter-cyrillic-standard-normal.woff2", import.meta.url),
  new URL("@fontsource-variable/inter/files/inter-latin-standard-normal.woff2", import.meta.url),
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  for (const font of FONTS) {
    preload(font.toString(), { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }

  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-dvh antialiased">
        <Suspense fallback={null}>
          <FocusStart />
        </Suspense>
        <ThemeProvider>
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
