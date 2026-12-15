import type { Metadata } from "next";
import { Courier_Prime, Crimson_Pro } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

const serif = Crimson_Pro({ subsets: ["latin"], variable: "--font-serif-face", display: "swap" });
const mono = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-mono-face", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Deltas — Forward deployed engineering roles", template: "%s — Deltas" },
  description: "Forward deployed engineering roles, and nothing else. Collected every hour from public job boards.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${mono.variable}`}>
      <body>
        <header className="site-header">
          <Link href="/">Deltas</Link>
          <span className="dim">Forward deployed roles only</span>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <span>Updated hourly from public job boards</span>
          <span>© {new Date().getUTCFullYear()}</span>
        </footer>
      </body>
    </html>
  );
}
