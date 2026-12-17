"use client";

import React, { useEffect, useState } from "react";
import { ChevronRight, ChevronLeft, RotateCcw, Sliders, Eye } from "lucide-react";
import {
  ChannelConfig,
  ChannelId,
  MixState,
  MusicalScale,
} from "@/types/artwork";
import { audioEngine } from "@/lib/audioEngine";
import { ORCHESTRAL_CHANNEL_ORDER } from "@/lib/synesthesia";

interface AbletonConsoleProps {
  mix: MixState;
  onChange: (next: MixState) => void;
  onReset: () => void;
  previewChannel: ChannelId | null;
  onPreviewChannel: (ch: ChannelId | null) => void;
  rootNoteName: string;
  activeScale: string;
}


export function AbletonConsole({
  mix,
  onChange,
  onReset,
  previewChannel,
  onPreviewChannel,
  rootNoteName,
  activeScale,
}: AbletonConsoleProps) {
  const [open, setOpen] = useState(false);
  const meterRefs = React.useRef<Partial<Record<ChannelId, HTMLDivElement | null>>>({});
  const gainSliderRefs = React.useRef<Partial<Record<ChannelId, HTMLInputElement | null>>>({});
  const gainTextRefs = React.useRef<Partial<Record<ChannelId, HTMLSpanElement | null>>>({});
  const lpfSliderRefs = React.useRef<Partial<Record<ChannelId, HTMLInputElement | null>>>({});
  const lpfTextRefs = React.useRef<Partial<Record<ChannelId, HTMLSpanElement | null>>>({});
  const visibleChannels = ORCHESTRAL_CHANNEL_ORDER;

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const tick = () => {
      const levels = audioEngine.getMeterLevels();
      const liveLpf = audioEngine.getLiveLpf();
      const liveGain = audioEngine.getLiveGain();
      for (const id of visibleChannels) {
        const el = meterRefs.current[id];
        if (el) {
          el.style.width = `${Math.round((levels[id] || 0) * 100)}%`;
        }
        const g = liveGain[id];
        if (g !== undefined) {
          const gSlider = gainSliderRefs.current[id];
          if (gSlider && document.activeElement !== gSlider) {
            gSlider.value = String(g);
          }
          const gTxt = gainTextRefs.current[id];
          if (gTxt) {
            gTxt.textContent = String(Math.round(g * 100));
          }
        }
        const hz = liveLpf[id];
        if (hz) {
          const slider = lpfSliderRefs.current[id];
          if (slider && document.activeElement !== slider) {
            slider.value = String(hz);
          }
          const txt = lpfTextRefs.current[id];
          if (txt) {
            txt.textContent = hz >= 1000 ? `${(hz / 1000).toFixed(1)}k` : String(hz);
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, visibleChannels]);

  const updateChannel = (
    id: ChannelId,
    patch: Partial<ChannelConfig>
  ) => {
    onChange({
      ...mix,
      channels: {
        ...mix.channels,
        [id]: {
          ...mix.channels[id],
          ...patch,
        },
      },
    });
  };

  const updateHsl = (
    id: ChannelId,
    key: keyof ChannelConfig["hsl"],
    val: number
  ) => {
    const current = mix.channels[id].hsl;
    const nextHsl = { ...current, [key]: val };
    if (key === "satMin" && val > nextHsl.satMax) nextHsl.satMax = val;
    if (key === "satMax" && val < nextHsl.satMin) nextHsl.satMin = val;
    if (key === "lightMin" && val > nextHsl.lightMax) nextHsl.lightMax = val;
    if (key === "lightMax" && val < nextHsl.lightMin) nextHsl.lightMin = val;

    updateChannel(id, { hsl: nextHsl });
  };

  return (
    <div className="hidden md:block">
      {/* Linguetta ">" in basso a sinistra */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-6 left-0 z-40 flex items-center gap-2 rounded-r-xl border border-l-0 border-white/15 bg-[#141419]/95 py-2.5 pl-3 pr-4 text-xs font-medium text-zinc-200 shadow-2xl backdrop-blur-md transition hover:bg-zinc-800 hover:text-white cursor-pointer"
          aria-label="Apri console audio"
        >
          <Sliders className="h-3.5 w-3.5 text-amber-400" />
          <span>Console</span>
          <ChevronRight className="h-4 w-4 text-zinc-400" />
        </button>
      )}

      {/* Slide-out Ableton-style Rack */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-[#101014]/96 backdrop-blur-2xl shadow-[0_-20px_60px_rgba(0,0,0,0.75)] transition-transform duration-300 ease-out ${
          open ? "translate-y-0" : "translate-y-full pointer-events-none"
        }`}
      >
        {/* Console Top Bar (Master Controls) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Chiudi
            </button>
            <div className="h-4 w-px bg-white/10" />
            <span className="font-mono text-xs font-semibold tracking-wider text-amber-400 uppercase">
              Studio Rack
            </span>
            <span className="rounded bg-white/5 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
              {rootNoteName} {activeScale}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            {/* BPM */}
            <label className="flex items-center gap-2 text-zinc-400">
              <span className="font-mono text-[11px]">BPM</span>
              <input
                type="range"
                min={60}
                max={148}
                value={mix.bpm}
                onChange={(e) => onChange({ ...mix, bpm: Number(e.target.value) })}
                className="w-20 accent-amber-400 cursor-pointer"
              />
              <span className="w-7 font-mono text-white">{mix.bpm}</span>
            </label>

            {/* Scale */}
            <label className="flex items-center gap-2 text-zinc-400">
              <span className="font-mono text-[11px]">SCALA</span>
              <select
                value={mix.scale}
                onChange={(e) =>
                  onChange({ ...mix, scale: e.target.value as MusicalScale })
                }
                className="rounded-md border border-white/10 bg-zinc-900 px-2 py-1 text-xs text-white outline-none cursor-pointer"
              >
                <option value="auto">Auto (Armonizzata)</option>
                <option value="major">Maggiore</option>
                <option value="lydian">Lidia</option>
                <option value="minor">Minore</option>
                <option value="pentatonic">Pentatonica</option>
                <option value="dorian">Dorica</option>
                <option value="chromatic">Cromatica (1:1)</option>
              </select>
            </label>

            {/* Transpose */}
            <label className="flex items-center gap-2 text-zinc-400">
              <span className="font-mono text-[11px]">PITCH</span>
              <input
                type="range"
                min={-12}
                max={12}
                value={mix.transpose}
                onChange={(e) =>
                  onChange({ ...mix, transpose: Number(e.target.value) })
                }
                className="w-16 accent-amber-400 cursor-pointer"
              />
              <span className="w-7 font-mono text-white">
                {mix.transpose > 0 ? `+${mix.transpose}` : mix.transpose}
              </span>
            </label>

            {/* Reverb & Delay */}
            <label className="flex items-center gap-2 text-zinc-400">
              <span className="font-mono text-[11px]">REV</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={mix.reverb}
                onChange={(e) =>
                  onChange({ ...mix, reverb: Number(e.target.value) })
                }
                className="w-16 accent-teal-400 cursor-pointer"
              />
            </label>

            <label className="flex items-center gap-2 text-zinc-400">
              <span className="font-mono text-[11px]">DLY</span>
              <input
                type="range"
                min={0}
                max={0.7}
                step={0.05}
                value={mix.delay}
                onChange={(e) =>
                  onChange({ ...mix, delay: Number(e.target.value) })
                }
                className="w-16 accent-teal-400 cursor-pointer"
              />
            </label>

            <label className="flex items-center gap-2 text-zinc-400" title="Profondità Sidechain">
              <span className="font-mono text-[11px]">SC</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={mix.sidechainDepth}
                onChange={(e) =>
                  onChange({ ...mix, sidechainDepth: Number(e.target.value) })
                }
                className="w-14 accent-amber-400 cursor-pointer"
              />
            </label>

            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
              title="Ripristina parametri"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>

        {/* 6 Orchestra Family Channel Strips */}
        <div className="grid grid-cols-6 gap-2.5 overflow-x-auto px-4 py-3.5">
          {visibleChannels.map((id) => {
            const ch = mix.channels[id];
            const isPreviewing = previewChannel === id;

            return (
              <div
                key={id}
                className="flex min-w-[180px] flex-col justify-between rounded-xl border border-white/10 bg-[#17171d] p-3"
              >
                {/* Strip Header */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: ch.color }}
                      />
                      <span className="text-xs font-semibold text-white">
                        {ch.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-zinc-400">
                      {ch.subtitle}
                    </p>
                    {id === "percussion" && (
                      <select
                        value={mix.drumMode ?? "kit"}
                        onChange={(e) =>
                          onChange({
                            ...mix,
                            drumMode: e.target.value as "kit" | "drumpad",
                          })
                        }
                        className="mt-1.5 w-full rounded-md border border-white/15 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 outline-none cursor-pointer hover:border-white/30"
                      >
                        <option value="kit">Batteria (Acustica)</option>
                        <option value="drumpad">Drumpad (Elettronica)</option>
                      </select>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewChannel(isPreviewing ? null : id)
                      }
                      title="Evidenzia pixel catturati sul quadro"
                      className={`rounded p-1 transition cursor-pointer ${
                        isPreviewing
                          ? "bg-amber-400 text-zinc-950"
                          : "bg-white/5 text-zinc-400 hover:text-white"
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateChannel(id, { mute: !ch.mute })}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition cursor-pointer ${
                        ch.mute
                          ? "bg-rose-500 text-white"
                          : "bg-white/8 text-zinc-400 hover:text-white"
                      }`}
                    >
                      M
                    </button>
                    <button
                      type="button"
                      onClick={() => updateChannel(id, { solo: !ch.solo })}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition cursor-pointer ${
                        ch.solo
                          ? "bg-amber-400 text-zinc-950"
                          : "bg-white/8 text-zinc-400 hover:text-white"
                      }`}
                    >
                      S
                    </button>
                  </div>
                </div>

                {/* Gain + VU Meter + Pan + Filter */}
                <div className="mt-2.5 space-y-1.5 text-[10px] text-zinc-400">
                  <div className="flex items-center gap-2">
                    <span className="w-7 font-mono">GAIN</span>
                    <input
                      ref={(el) => {
                        gainSliderRefs.current[id] = el;
                      }}
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.02}
                      value={ch.gain}
                      onChange={(e) =>
                        updateChannel(id, { gain: Number(e.target.value) })
                      }
                      className="flex-1 accent-white cursor-pointer"
                    />
                    <span
                      ref={(el) => {
                        gainTextRefs.current[id] = el;
                      }}
                      className="w-7 text-right font-mono text-zinc-300"
                    >
                      {Math.round(ch.gain * 100)}
                    </span>
                  </div>

                  {/* VU Meter */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                    <div
                      ref={(el) => {
                        meterRefs.current[id] = el;
                      }}
                      className="h-full"
                      style={{
                        width: "0%",
                        backgroundColor: ch.color,
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="w-7 font-mono">LPF</span>
                    <input
                      ref={(el) => {
                        lpfSliderRefs.current[id] = el;
                      }}
                      type="range"
                      min={250}
                      max={16000}
                      step={50}
                      value={ch.filterFreq}
                      onChange={(e) =>
                        updateChannel(id, { filterFreq: Number(e.target.value) })
                      }
                      className="flex-1 accent-zinc-400 cursor-pointer"
                    />
                    <span
                      ref={(el) => {
                        lpfTextRefs.current[id] = el;
                      }}
                      className="w-9 text-right font-mono text-zinc-400"
                    >
                      {ch.filterFreq >= 1000
                        ? `${(ch.filterFreq / 1000).toFixed(1)}k`
                        : ch.filterFreq}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="w-7 font-mono">PAN</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={ch.pan}
                      onChange={(e) =>
                        updateChannel(id, { pan: Number(e.target.value) })
                      }
                      className="flex-1 accent-zinc-400 cursor-pointer"
                    />
                    <span className="w-7 text-right font-mono text-zinc-400">
                      {ch.pan === 0
                        ? "C"
                        : ch.pan < 0
                        ? `L${Math.abs(Math.round(ch.pan * 10))}`
                        : `R${Math.round(ch.pan * 10)}`}
                    </span>
                  </div>
                </div>

                {/* HSL Range Selector */}
                <div className="mt-3 border-t border-white/8 pt-2 text-[10px]">
                  <div className="mb-1 flex items-center justify-between text-zinc-400">
                    <span className="font-mono uppercase tracking-wider">
                      Selettore HSL
                    </span>
                    <span className="font-mono text-[9px] text-zinc-500">
                      S:{ch.hsl.satMin}-{ch.hsl.satMax}% L:{ch.hsl.lightMin}-
                      {ch.hsl.lightMax}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                    <label className="flex flex-col text-zinc-500">
                      <span>Sat Min</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={ch.hsl.satMin}
                        onMouseEnter={() => onPreviewChannel(id)}
                        onMouseLeave={() => onPreviewChannel(null)}
                        onChange={(e) =>
                          updateHsl(id, "satMin", Number(e.target.value))
                        }
                        className="accent-amber-400 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col text-zinc-500">
                      <span>Sat Max</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={ch.hsl.satMax}
                        onMouseEnter={() => onPreviewChannel(id)}
                        onMouseLeave={() => onPreviewChannel(null)}
                        onChange={(e) =>
                          updateHsl(id, "satMax", Number(e.target.value))
                        }
                        className="accent-amber-400 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col text-zinc-500">
                      <span>Lum Min</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={ch.hsl.lightMin}
                        onMouseEnter={() => onPreviewChannel(id)}
                        onMouseLeave={() => onPreviewChannel(null)}
                        onChange={(e) =>
                          updateHsl(id, "lightMin", Number(e.target.value))
                        }
                        className="accent-sky-400 cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col text-zinc-500">
                      <span>Lum Max</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={ch.hsl.lightMax}
                        onMouseEnter={() => onPreviewChannel(id)}
                        onMouseLeave={() => onPreviewChannel(null)}
                        onChange={(e) =>
                          updateHsl(id, "lightMax", Number(e.target.value))
                        }
                        className="accent-sky-400 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
