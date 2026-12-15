"use client";

import React, { createContext, useContext, useState, useSyncExternalStore } from "react";
import { Volume2, Sparkles } from "lucide-react";
import { audioEngine } from "@/lib/audioEngine";

interface AudioContextValue {
  audioUnlocked: boolean;
  unlockAudio: () => Promise<void>;
}

const AudioUnlockContext = createContext<AudioContextValue>({
  audioUnlocked: false,
  unlockAudio: async () => {},
});

export function useAudioUnlock() {
  return useContext(AudioUnlockContext);
}

const emptySubscribe = () => () => {};

export function AudioOnboardingProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [localDismissed, setLocalDismissed] = useState(false);

  const storedDismissed = useSyncExternalStore(
    emptySubscribe,
    () => sessionStorage.getItem("tsoa_audio_prompt_seen") === "1",
    () => true
  );
  const dismissed = localDismissed || storedDismissed;

  const unlockAudio = async () => {
    try {
      await audioEngine.unlock();
      setAudioUnlocked(true);
    } catch {
      // Ignore if browser requires another gesture
    } finally {
      setLocalDismissed(true);
      if (typeof window !== "undefined") {
        sessionStorage.setItem("tsoa_audio_prompt_seen", "1");
      }
    }
  };

  return (
    <AudioUnlockContext.Provider value={{ audioUnlocked, unlockAudio }}>
      {children}

      {!dismissed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audio-onboarding-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121216] p-7 text-center shadow-2xl">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/5 text-amber-300">
              <Volume2 className="h-7 w-7" />
            </div>

            <h2
              id="audio-onboarding-title"
              className="text-xl font-medium tracking-tight text-white"
            >
              Alza il volume per iniziare
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
              TSOA trasforma i colori di ogni dipinto in uno spartito musicale
              vivo. Attiva l&apos;audio del tuo dispositivo e alza il volume per
              godere appieno dell&apos;esperienza sinestetica.
            </p>

            <button
              type="button"
              onClick={unlockAudio}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-medium text-zinc-950 transition hover:bg-zinc-200 active:scale-[0.99] cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              Attiva l&apos;audio ed entra
            </button>

            <button
              type="button"
              onClick={() => {
                setLocalDismissed(true);
                sessionStorage.setItem("tsoa_audio_prompt_seen", "1");
              }}
              className="mt-3 text-xs text-zinc-500 transition hover:text-zinc-300 cursor-pointer"
            >
              Continua in silenzio (attiverai l&apos;audio al Play)
            </button>
          </div>
        </div>
      )}
    </AudioUnlockContext.Provider>
  );
}
