import { useCallback, useSyncExternalStore } from "react";

/**
 * An optional click when a home rack key is pressed. Off by default and
 * remembered per browser. The sound is synthesized with Web Audio (a short
 * filtered noise burst plus a low thump), so there is no audio file to fetch,
 * and the AudioContext is only created on the first press after opting in.
 */
const STORAGE_KEY = "sdt:key-sounds";
const EVENT = "sdt:key-sounds";

function read(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useKeySounds(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, read, () => false);
  const setEnabled = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
    } catch {
      /* private mode: the choice lasts for this page only */
    }
    window.dispatchEvent(new Event(EVENT));
    if (next) playKeyClick();
  }, []);
  return [enabled, setEnabled];
}

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** One mechanical key click. Safe to call anywhere; it fails silently. */
export function playKeyClick(): void {
  try {
    if (typeof window === "undefined" || !("AudioContext" in window)) return;
    context ??= new AudioContext();
    const ctx = context;
    if (ctx.state === "suspended") void ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.03), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    const now = ctx.currentTime;
    // Slight variation per press, like real switches.
    const pitch = 1 + (Math.random() - 0.5) * 0.12;

    const tick = ctx.createBufferSource();
    tick.buffer = noise;
    tick.playbackRate.value = pitch;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 3200 * pitch;
    band.Q.value = 0.9;
    const tickGain = ctx.createGain();
    tickGain.gain.value = 0.22;
    tick.connect(band).connect(tickGain).connect(ctx.destination);

    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(190 * pitch, now);
    thump.frequency.exponentialRampToValueAtTime(70, now + 0.05);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.16, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    thump.connect(thumpGain).connect(ctx.destination);

    tick.start(now);
    thump.start(now);
    thump.stop(now + 0.07);
  } catch {
    /* audio is a nicety; never let it break a key press */
  }
}
