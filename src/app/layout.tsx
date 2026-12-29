import type { Metadata, Viewport } from "next";
import { Geist_Mono, Great_Vibes, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plus-jakarta",
});

const greatVibes = Great_Vibes({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-great-vibes",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "BMT Lifeprint — Book Your Slot | Shillong",
  description:
    "Streetwear barbershop appointment booking in Shillong, Meghalaya. Pick your cut, choose an IST time slot, and reserve instantly with zero wait.",
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
};

// Applies the saved theme before first paint so there is no color flash.
const themeInitScript = `(function(){try{var t=localStorage.getItem("bmt_theme");var dark=["dark","streetwear","teal","violet"];var light=["light","daylight"];document.documentElement.setAttribute("data-theme",light.indexOf(t)!==-1?"light":"dark");}catch(e){document.documentElement.setAttribute("data-theme","dark");}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${spaceGrotesk.variable} ${plusJakartaSans.variable} ${greatVibes.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        className="min-h-screen bg-[var(--bg-canvas)] font-sans text-[var(--text-primary)] antialiased selection:bg-[var(--accent-primary)] selection:text-[var(--accent-ink)]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
