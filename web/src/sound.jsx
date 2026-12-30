import { useState } from "react";

const SOUND_KEY = "kani-sound";

export function soundEnabled() {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on) {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
}

// `compact` is a single note for the drill bar, struck through when off.
export function SoundToggle({ compact = false, short = false }) {
  const [on, setOn] = useState(soundEnabled);
  return (
    <button
      type="button"
      className={compact ? `icon-btn sound-note${on ? "" : " off"}` : "text-btn sound-toggle"}
      aria-label={compact || short ? "Sound" : undefined}
      aria-pressed={on}
      onClick={() => {
        const next = !on;
        setOn(next);
        setSoundEnabled(next);
      }}
    >
      {compact ? "♪" : short ? (on ? "On" : "Off") : on ? "Sound on" : "Sound off"}
    </button>
  );
}
