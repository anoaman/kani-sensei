import { useMemo, useRef, useState } from "react";

const TYPE_NAME = { r: "Radical", k: "Kanji", v: "Vocabulary" };
const STATE_ORDER = ["fresh", "unchecked", "relearn", "guru", "master", "burned"];
const STATE_LABEL = {
  fresh: "Not started",
  unchecked: "To check",
  relearn: "Relearning",
  guru: "Guru",
  master: "Master+",
  burned: "Burned",
};

function stateOf(stage) {
  if (stage == null) return "fresh";
  if (stage <= 0) return "unchecked";
  if (stage <= 4) return "relearn";
  if (stage <= 6) return "guru";
  if (stage <= 8) return "master";
  return "burned";
}

// One dot per item, for the levels you've restarted.
export default function Sky({ sky, levels, go }) {
  const [filter, setFilter] = useState("all");
  const [hover, setHover] = useState(null);
  const wrapRef = useRef(null);
  const byLevel = useMemo(() => new Map(levels.map((level) => [level.level, level])), [levels]);
  const totals = useMemo(() => {
    const out = Object.fromEntries(STATE_ORDER.map((state) => [state, 0]));
    for (const level of sky) for (const item of level.items) out[stateOf(item[4])] += 1;
    return out;
  }, [sky]);

  function onOver(event) {
    const dot = event.target.closest("[data-i]");
    if (!dot || !wrapRef.current) return;
    const [levelIndex, itemIndex] = dot.dataset.i.split(":").map(Number);
    const item = sky[levelIndex].items[itemIndex];
    const box = dot.getBoundingClientRect();
    const host = wrapRef.current.getBoundingClientRect();
    // Keep the tooltip inside the map on both edges.
    const half = 115;
    const x = Math.max(half, Math.min(host.width - half, box.left - host.left + box.width / 2));
    setHover({ item, level: sky[levelIndex].level, x, y: box.top - host.top });
  }

  return (
    <section className="sky-section">
      <div className="sky-head">
        <div>
          <h2>Memory sky</h2>
        </div>
        <div className="sky-filter">
          {[["all", "All"], ["r", "Radicals"], ["k", "Kanji"], ["v", "Vocab"]].map(([id, label]) => (
            <button key={id} className={filter === id ? "active" : ""} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className={`sky filter-${filter}`} ref={wrapRef} onMouseOver={onOver} onMouseLeave={() => setHover(null)} onClick={onOver}>
        {sky.map((level, levelIndex) => {
          const info = byLevel.get(level.level);
          return (
            <div key={level.level} className={`sky-col${info?.started ? " started" : ""}${info?.passed ? " passed" : ""}`} style={{ "--d": `${levelIndex * 35}ms` }}>
              <button className="sky-label" onClick={(event) => { event.stopPropagation(); go(`/level/${level.level}`); }}>
                {level.level}
              </button>
              <div className="sky-dots">
                {level.items.map((item, itemIndex) => (
                  <i key={item[0]} data-i={`${levelIndex}:${itemIndex}`} className={`dot s-${stateOf(item[4])} y-${item[1]}`} />
                ))}
              </div>
            </div>
          );
        })}
        {hover ? (
          <div className="sky-tip" style={{ left: hover.x, top: hover.y }}>
            <span className={`tip-glyph y-${hover.item[1]}`} lang="ja">{hover.item[2] || "・"}</span>
            <span>
              <b>{hover.item[3]}</b>
              <small>{TYPE_NAME[hover.item[1]]} · level {hover.level} · {STATE_LABEL[stateOf(hover.item[4])]}</small>
            </span>
          </div>
        ) : null}
      </div>
      <div className="sky-legend">
        {STATE_ORDER.filter((state) => totals[state]).map((state) => (
          <span key={state}><i className={`dot s-${state}`} />{STATE_LABEL[state]} <b>{totals[state]}</b></span>
        ))}
      </div>
    </section>
  );
}
