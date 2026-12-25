import type { Metadata } from "next";
import { Source_Serif_4, Source_Sans_3 } from "next/font/google";
import "./globals.css";
import DemoConsentGate from "@/components/DemoConsentGate";

const sourceSerif = Source_Serif_4({
  variable: "--font-serif",
  subsets: ["latin"],
});

const sourceSans = Source_Sans_3({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Used for the live site. On a Vercel preview, Next.js uses the preview's own address instead.
  metadataBase: new URL("https://www.publicai.uk"),
  title: "Public AI | A working prototype for news, justice and planning",
  description:
    "A working prototype by Public AI of a UK public AI service, with answers on news, justice and planning drawn from public data feeds through structured tool calls. Not an official service.",
  openGraph: {
    title: "Public AI: a working prototype",
    description:
      "What AI could look like as UK public infrastructure: a news companion, justice guide and planning assistant, each drawing on real public data feeds.",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en-GB"
      className={`${sourceSerif.variable} ${sourceSans.variable} antialiased`}
    >
      <body className="min-h-screen bg-stone-50 text-stone-900 font-sans">
        <DemoConsentGate />
        {children}
      </body>
    </html>
  );
}
