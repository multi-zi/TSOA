import LZString from "lz-string";
import { LayerId, MixState } from "@/types/artwork";
import { createDefaultMixState, LAYER_ORDER } from "./hans";

export function encodeMixToParam(mix: MixState): string {
  const compact = {
    b: mix.bpm,
    s: mix.scale,
    t: mix.transpose,
    r: Number(mix.reverb.toFixed(2)),
    d: Number(mix.delay.toFixed(2)),
    sd: Number(mix.sidechainDepth.toFixed(2)),
    dm: mix.drumMode,
    c: Object.fromEntries(
      LAYER_ORDER.map((id) => {
        const ch = mix.channels[id];
        return [
          id,
          {
            g: Number(ch.gain.toFixed(2)),
            p: Number(ch.pan.toFixed(2)),
            m: ch.mute ? 1 : 0,
            o: ch.solo ? 1 : 0,
            f: Math.round(ch.filterFreq),
            h: [
              ch.hsl.hueMin,
              ch.hsl.hueMax,
              ch.hsl.satMin,
              ch.hsl.satMax,
              ch.hsl.lightMin,
              ch.hsl.lightMax,
            ],
          },
        ];
      })
    ),
  };
  return LZString.compressToEncodedURIComponent(JSON.stringify(compact));
}

export function decodeMixFromParam(param: string | null | undefined): MixState | null {
  if (!param) return null;
  try {
    const raw = LZString.decompressFromEncodedURIComponent(param);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const base = createDefaultMixState(typeof parsed.b === "number" ? parsed.b : 112);
    if (parsed.s) base.scale = parsed.s;
    if (typeof parsed.t === "number") base.transpose = parsed.t;
    if (typeof parsed.r === "number") base.reverb = parsed.r;
    if (typeof parsed.d === "number") base.delay = parsed.d;
    if (typeof parsed.sd === "number") base.sidechainDepth = parsed.sd;
    if (parsed.dm === "kit" || parsed.dm === "drumpad") base.drumMode = parsed.dm;

    if (parsed.c && typeof parsed.c === "object") {
      for (const id of LAYER_ORDER as LayerId[]) {
        const item = parsed.c[id];
        if (!item) continue;
        if (typeof item.g === "number") base.channels[id].gain = item.g;
        if (typeof item.p === "number") base.channels[id].pan = item.p;
        if (typeof item.m === "number") base.channels[id].mute = Boolean(item.m);
        if (typeof item.o === "number") base.channels[id].solo = Boolean(item.o);
        if (typeof item.f === "number") base.channels[id].filterFreq = item.f;
        if (Array.isArray(item.h) && item.h.length === 6) {
          base.channels[id].hsl = {
            hueMin: item.h[0],
            hueMax: item.h[1],
            satMin: item.h[2],
            satMax: item.h[3],
            lightMin: item.h[4],
            lightMax: item.h[5],
          };
        }
      }
    }
    return base;
  } catch {
    return null;
  }
}
