import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "@fontsource-variable/inter/wght.css";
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
    { media: "(prefers-color-scheme: light)", color: "#dfe2f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1024" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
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
