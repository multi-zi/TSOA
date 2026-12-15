"use client";

import React, { createContext, useContext, useState, useSyncExternalStore } from "react";
import { Volume2 } from "lucide-react";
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audio-onboarding-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl border border-[#e8eaed]">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#f1f3f4] text-[#1a73e8]">
              <Volume2 className="h-7 w-7" />
            </div>

            <h2
              id="audio-onboarding-title"
              className="text-xl font-normal tracking-tight text-[#202124]"
            >
              Alza il volume per iniziare
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#5f6368]">
              Ogni dipinto si trasforma in uno spartito musicale vivo. Attiva
              l&apos;audio e alza il volume del dispositivo per l&apos;esperienza
              sinestetica completa.
            </p>

            <button
              type="button"
              onClick={unlockAudio}
              className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-[#202124] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#3c4043] active:scale-[0.99] cursor-pointer"
            >
              Attiva l&apos;audio ed entra
            </button>

            <button
              type="button"
              onClick={() => {
                setLocalDismissed(true);
                sessionStorage.setItem("tsoa_audio_prompt_seen", "1");
              }}
              className="mt-3 text-xs text-[#5f6368] transition hover:text-[#202124] cursor-pointer"
            >
              Continua senza audio
            </button>
          </div>
        </div>
      )}
    </AudioUnlockContext.Provider>
  );
}
