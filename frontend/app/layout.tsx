import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DocLens · Answers from your documents",
  description: "Ask across your PDFs and trace every answer to its source.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
