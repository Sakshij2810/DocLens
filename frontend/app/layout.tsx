import type { Metadata } from "next";
import { DM_Mono, Inter } from "next/font/google";
import "./globals.css";
import { BackendWakeupGate } from "../features/system/components/backend-wakeup-gate";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
});

const dmMono = DM_Mono({
  weight: ["400", "500"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-dm-mono",
});

export const metadata: Metadata = {
  title: "DocLens · Answers from your documents",
  description:
    "Ask questions across your documents and trace every answer to its source.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        className={`${inter.className} ${dmMono.variable} m-0 min-h-screen bg-white text-neutral-950 antialiased`}
      >
        <BackendWakeupGate>{children}</BackendWakeupGate>
      </body>
    </html>
  );
}
