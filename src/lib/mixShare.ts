import LZString from "lz-string";
import { ChannelId, MappingMode, MixState } from "@/types/artwork";
import { createDefaultMixState } from "./synesthesia";

export function encodeMixToParam(mix: MixState): string {
  const compact = {
    b: mix.bpm,
    s: mix.scale,
    t: mix.transpose,
    r: Number(mix.reverb.toFixed(2)),
    d: Number(mix.delay.toFixed(2)),
    mm: mix.mappingMode,
    sd: Number(mix.sidechainDepth.toFixed(2)),
    c: Object.fromEntries(
      (Object.keys(mix.channels) as ChannelId[]).map((id) => {
        const ch = mix.channels[id];
        return [
          id,
          {
            g: Number(ch.gain.toFixed(2)),
            p: Number(ch.pan.toFixed(2)),
            m: ch.mute ? 1 : 0,
            o: ch.solo ? 1 : 0,
            f: Math.round(ch.filterFreq),
            i: ch.instrument,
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
    // Legacy links without `mm` default to "electronic-legacy" for exact backward compatibility
    const mode: MappingMode = parsed.mm || "electronic-legacy";
    const base = createDefaultMixState(
      typeof parsed.b === "number" ? parsed.b : 114,
      mode
    );
    if (parsed.s) base.scale = parsed.s;
    if (typeof parsed.t === "number") base.transpose = parsed.t;
    if (typeof parsed.r === "number") base.reverb = parsed.r;
    if (typeof parsed.d === "number") base.delay = parsed.d;
    if (typeof parsed.sd === "number") base.sidechainDepth = parsed.sd;

    if (parsed.c && typeof parsed.c === "object") {
      for (const id of Object.keys(base.channels) as ChannelId[]) {
        const c = parsed.c[id];
        if (!c) continue;
        const ch = base.channels[id];
        if (typeof c.g === "number") ch.gain = c.g;
        if (typeof c.p === "number") ch.pan = c.p;
        ch.mute = Boolean(c.m);
        ch.solo = Boolean(c.o);
        if (typeof c.f === "number") ch.filterFreq = c.f;
        if (c.i) ch.instrument = c.i;
        if (Array.isArray(c.h) && c.h.length === 6) {
          ch.hsl = {
            hueMin: c.h[0],
            hueMax: c.h[1],
            satMin: c.h[2],
            satMax: c.h[3],
            lightMin: c.h[4],
            lightMax: c.h[5],
          };
        }
      }
    }
    return base;
  } catch {
    return null;
  }
}
