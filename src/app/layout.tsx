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
  title: "TSOA — Art & Synesthesia | Da Immagine a Spartito Musicale",
  description:
    "Esplora capolavori in pubblico dominio e ascolta la musica generata dai loro colori.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="it"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-white text-[#202124] font-sans selection:bg-blue-500/20">
        <AudioOnboardingProvider>{children}</AudioOnboardingProvider>
      </body>
    </html>
  );
}
