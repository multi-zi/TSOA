import type { Metadata } from "next";
import { Roboto_Mono } from "next/font/google";
import "./globals.css";
import { AudioOnboardingProvider } from "@/components/AudioOnboardingModal";

const robotoMono = Roboto_Mono({
  variable: "--font-roboto-mono",
  subsets: ["latin"],
  weight: ["100", "300", "400", "500", "700"],
});

export const metadata: Metadata = {
  title: "TSOA — The Sound of Art | Quadri in Musica",
  description:
    "Esplora capolavori in pubblico dominio o carica le tue opere per ascoltarle trasformate in musica elettronica generativa.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="it"
      className={`${robotoMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full bg-[#131313] text-[#999999] font-mono selection:bg-[#987F28]/35 selection:text-white">
        <AudioOnboardingProvider>{children}</AudioOnboardingProvider>
      </body>
    </html>
  );
}
