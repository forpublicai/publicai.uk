"use client";

import { Source_Serif_4, Source_Sans_3 } from "next/font/google";
import "./globals.css";
import ErrorPage from "./error";

const sourceSerif = Source_Serif_4({
  variable: "--font-serif",
  subsets: ["latin"],
});

const sourceSans = Source_Sans_3({
  variable: "--font-sans",
  subsets: ["latin"],
});

// Shown when the root layout itself crashes. It replaces the layout, so it brings its own fonts and styles.
export default function GlobalError({ unstable_retry }: { unstable_retry: () => void }) {
  return (
    <html
      lang="en-GB"
      className={`${sourceSerif.variable} ${sourceSans.variable} antialiased`}
    >
      <body className="min-h-screen bg-stone-50 text-stone-900 font-sans">
        <title>Something went wrong | Public AI prototype</title>
        <ErrorPage unstable_retry={unstable_retry} />
      </body>
    </html>
  );
}
