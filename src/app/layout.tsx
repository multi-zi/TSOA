import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AudioOnboardingProvider } from "@/components/AudioOnboardingModal";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TSOA — Sinestesia | Da Immagine a Spartito Musicale",
  description:
    "Trasforma i capolavori dei musei in musica attraverso i loro colori. Esplora opere CC0 e modella il suono in tempo reale.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="it"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full bg-[#09090b] text-zinc-100 font-sans selection:bg-amber-400/30 selection:text-white">
        <AudioOnboardingProvider>{children}</AudioOnboardingProvider>
      </body>
    </html>
  );
}
