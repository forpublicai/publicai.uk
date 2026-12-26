import type { Metadata } from "next";
import { Source_Serif_4, Source_Sans_3 } from "next/font/google";
import "./globals.css";
import DemoConsentGate from "@/components/DemoConsentGate";
import { isDemoMode } from "@/lib/demo-mode";

const sourceSerif = Source_Serif_4({
  variable: "--font-serif",
  subsets: ["latin"],
});

const sourceSans = Source_Sans_3({
  variable: "--font-sans",
  subsets: ["latin"],
});

const LIVE = {
  title: "Public AI | A working prototype for news, justice and planning",
  description:
    "A working prototype by Public AI of a UK public AI service, with answers on news, justice and planning drawn from public data feeds through structured tool calls. Not an official service.",
  openGraph: {
    title: "Public AI: a working prototype",
    description:
      "What AI could look like as UK public infrastructure: a news companion, justice guide and planning assistant, each drawing on real public data feeds.",
  },
};

const DEMO = {
  title: "Public AI | A demo for news, justice and planning",
  description:
    "A demo by Public AI of what a UK public AI service could look like, with made-up conversations on news, justice and planning. Not an official service.",
  openGraph: {
    title: "Public AI: a demo",
    description:
      "What AI could look like as UK public infrastructure: a news companion, justice guide and planning assistant, shown in made-up conversations.",
  },
};

export function generateMetadata(): Metadata {
  return {
    // Used for the live site. On a Vercel preview, Next.js uses the preview's own address instead.
    metadataBase: new URL("https://www.publicai.uk"),
    ...(isDemoMode() ? DEMO : LIVE),
    twitter: { card: "summary_large_image" },
  };
}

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
        <DemoConsentGate isDemo={isDemoMode()} />
        {children}
      </body>
    </html>
  );
}
