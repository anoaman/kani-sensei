import { useEffect, useRef, useState } from "react";
import { Glyph } from "./LevelPages.jsx";

// Pins the drill to the part of the screen the phone keyboard leaves visible.
export function useVisibleFrame(active) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return undefined;
    const view = window.visualViewport;
    const root = document.documentElement;
    root.classList.add("is-drilling");
    function fit() {
      if (!view || view.scale > 1.01) return; // zoomed in by hand: leave it alone
      el.style.setProperty("--view-h", `${view.height}px`);
      el.style.setProperty("--view-top", `${view.offsetTop}px`);
    }
    fit();
    view?.addEventListener("resize", fit);
    view?.addEventListener("scroll", fit);
    return () => {
      root.classList.remove("is-drilling");
      view?.removeEventListener("resize", fit);
      view?.removeEventListener("scroll", fit);
    };
  }, [active]);
  return ref;
}

function dayLabel(iso) {
  const at = new Date(iso);
  const midnight = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(at) - midnight(new Date())) / 86400000);
  if (days <= 0) return "later today";
  if (days === 1) return "tomorrow";
  return at.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const ROUNDS = 3; // clean Relearn rounds before Guru
const FLOOR = 2; // the stage a miss drops to

// Where the item just moved, once both halves are in.
export function StageMove({ result }) {
  const { stage, previous_stage: before, stage_name: name } = result;
  const down = stage < before || (result.mode === "check" && stage < 5);
  const held = stage === before;
  const rounds = stage < 5 ? Math.max(0, stage - FLOOR) : 0;
  const label = held ? `Held at ${stage < 5 ? "Relearn" : name}`
    : down ? (stage < 5 ? "Into Relearn" : `Down to ${name}`)
      : stage < 5 ? `Clean round ${rounds} of ${ROUNDS}`
        : `Up to ${name}`;
  return (
    <div className={`stage-move ${down ? "down" : held ? "" : "up"}`}>
      {stage < 5 ? (
        <span className="rungs" aria-hidden="true">
          {Array.from({ length: ROUNDS }, (_, i) => (
            <i key={i} className={i < rounds ? (!down && !held && i === rounds - 1 ? "on new" : "on") : ""} />
          ))}
        </span>
      ) : <span className="stage-seal" lang="ja" aria-hidden="true">{down ? "落" : held ? "留" : "昇"}</span>}
      <span>
        <b>{label}</b>
        {result.next_review_at ? <small>Next round {dayLabel(result.next_review_at)}</small> : null}
      </span>
    </div>
  );
}

const ASK = {
  parts: () => "Tap the parts it's made of",
  word: (card) => `Build the word: ${card.meaning}`,
  spot: (card) => `Tap the one that means ${card.meaning}`,
  reading: () => "Build the reading",
};

// One quick recall with the answer out of sight. Optional, and never scored.
export function MissExercise({ exercise, card, item, onDone }) {
  const [picked, setPicked] = useState([]); // tile ids, in order
  const [wrong, setWrong] = useState(null);
  const { kind, answer, tiles, ordered } = exercise;
  const labelOf = (id) => tiles.find((tile) => tile.id === id).label;
  const got = picked.map(labelOf);
  const done = got.length === answer.length;

  function tap(tile) {
    if (done || picked.includes(tile.id)) return;
    const right = ordered
      ? answer[got.length] === tile.label
      : answer.includes(tile.label);
    if (!right) {
      setWrong(tile.id);
      window.setTimeout(() => setWrong((id) => (id === tile.id ? null : id)), 420);
      return;
    }
    const next = [...picked, tile.id];
    setPicked(next);
    if (next.length === answer.length) onDone();
  }

  return (
    <div className="exercise">
      {kind === "parts" || kind === "reading" ? (
        <div className="drill-glyph small"><Glyph item={item} className="chars" /></div>
      ) : null}
      <h3>{ASK[kind](card)}</h3>
      {kind !== "spot" ? (
        <div className="slots" lang="ja" aria-label={`${got.length} of ${answer.length} placed`}>
          {answer.map((_, i) => <span key={i} className={got[i] ? "on" : ""}>{got[i] || ""}</span>)}
        </div>
      ) : null}
      <div className={`tiles ${kind}`}>
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            lang="ja"
            className={`${picked.includes(tile.id) ? "right" : ""}${wrong === tile.id ? " wrong shake" : ""}`}
            disabled={picked.includes(tile.id) || done}
            onClick={() => tap(tile)}
          >
            {tile.label}
          </button>
        ))}
      </div>
      <p className="exercise-note" role="status">{done ? "That's it." : wrong != null ? "Not that one." : ""}</p>
    </div>
  );
}
