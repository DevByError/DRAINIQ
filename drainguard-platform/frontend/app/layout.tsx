import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const ui = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });

export const metadata: Metadata = {
  title: "DrainGuard AI – flood monitoring",
  description: "Live water-level monitoring, flow estimation and flood forecasting for Malaysian drains and rivers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={ui.variable}>
      <body>{children}</body>
    </html>
  );
}
