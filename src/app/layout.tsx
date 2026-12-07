import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TailScope · Solana pool screener",
  description: "Screen Solana liquidity pools and record risk-first decisions.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
