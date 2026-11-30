import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Taya — Sino ang taya?", template: "%s · Taya" },
  description: "Walang gulatan sa bayaran. Fair, simple, at transparent ang hatian.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Taya", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#1F4D3A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fil">
      <body className="font-sans">{children}</body>
    </html>
  );
}
