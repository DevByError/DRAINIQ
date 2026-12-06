import type { Metadata } from "next";
import { Inter, Noto_Sans_Arabic, Noto_Sans_Tamil } from "next/font/google";
import "./globals.css";
import { LanguageProvider } from "@/lib/i18n";

const ui = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const arabic = Noto_Sans_Arabic({ subsets: ["arabic"], variable: "--font-ar", display: "swap" });
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-ta", display: "swap" });

export const metadata: Metadata = {
  title: "DRAINIQ – flood monitoring",
  description: "Live water-level monitoring, flow estimation and flood forecasting for Malaysian drains and rivers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${arabic.variable} ${tamil.variable}`}>
      <body><LanguageProvider>{children}</LanguageProvider></body>
    </html>
  );
}
