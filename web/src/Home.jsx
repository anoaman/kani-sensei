import { useEffect, useState } from "react";
import { api } from "./api.js";
import DrillSession from "./DrillSession.jsx";
import { InspectDrawer } from "./InspectCard.jsx";
import KanjiField from "./KanjiField.jsx";

function pickNext(levels) {
  const started = levels.filter((level) => level.started);
  for (const mode of ["reviews", "relearn", "check"]) {
    const hit = started.find((level) => level[mode] > 0);
    if (hit) return { level: hit.level, mode };
  }
  const fresh = levels.find((level) => !level.started);
  return fresh ? { level: fresh.level, mode: null } : null;
}

export function Notebook({ go }) {
  const [stats, setStats] = useState(null);
  const [openId, setOpenId] = useState(null);
  useEffect(() => {
    api.drillStats().then(setStats).catch(() => setStats(null));
  }, []);
  if (!stats) return null;
  const notes = stats.notebook || [];
  if (!stats.week_total && !notes.length) return null;
  const levels = notes.map((item) => item.level).filter((level) => level);
  const min = levels.length ? Math.min(...levels) : 1;
  const max = levels.length ? Math.max(...levels) : 60;
  return (
    <section className="notebook-strip">
      <div className="notebook-head">
        <div>
          <h3>Recent misses</h3>
          {stats.week_accuracy != null ? <span className="muted">{stats.week_accuracy}% right this week</span> : null}
        </div>
        {notes.length ? (
          <button
            type="button"
            className="ghost-btn"
            onClick={() => go("session", {
              pool: "misses",
              min,
              max,
              types: "radical,kanji,vocabulary",
            })}
          >
            Drill these
          </button>
        ) : null}
      </div>
      {notes.length ? (
        <div className="glyph-row">
          {notes.map((item) => (
            <button key={item.subject_id} type="button" className="glyph-chip" onClick={() => setOpenId(item.subject_id)}>
              <span className="glyph" lang="ja">{item.characters || "・"}</span>
              <span className="meta">{item.miss_count} {item.miss_count === 1 ? "miss" : "misses"}</span>
            </button>
          ))}
        </div>
      ) : <p className="muted">No misses this week.</p>}
      {openId ? <InspectDrawer subjectId={openId} onClose={() => setOpenId(null)} /> : null}
    </section>
  );
}

function NothingDue({ levels, go }) {
  const next = pickNext(levels || []);
  return (
    <div className="nothing-due">
      <h1>Nothing due today.</h1>
      {next ? (
        <button className="go-btn wide" onClick={() => go(next.mode ? `/level/${next.level}/${next.mode}` : `/level/${next.level}`)}>
          {next.mode ? `Continue level ${next.level}` : `Start level ${next.level}`}
        </button>
      ) : null}
    </div>
  );
}

// Today. `open` (the /today route) is the same screen with the drill filling it.
export default function Home({ open, go, onFocus }) {
  const [levels, setLevels] = useState(null);
  const [sky, setSky] = useState(null);
  const [settled, setSettled] = useState(false); // nothing left to answer
  // On a phone the question gets the screen; the kanji come out once it's done.
  const roomy = window.matchMedia("(min-width: 861px)").matches || settled;

  useEffect(() => {
    if (!roomy || levels) return;
    api.levels().then((data) => setLevels(data.levels)).catch(() => {});
    api.sky().then((data) => setSky(data.levels)).catch(() => {});
  }, [roomy, levels]);

  return (
    <main className={`home${open ? " is-open" : ""}`}>
      <div className="home-welcome">
        {open ? null : <p className="home-hello"><span lang="ja">おかえり</span>, Kibz</p>}
        <DrillSession daily inline={!open} go={go} onFocus={onFocus} onSettled={setSettled} empty={<NothingDue levels={levels} go={go} />} />
      </div>
      {!open && roomy && sky ? <KanjiField sky={sky} onOpenLevel={(level) => go(`/level/${level}`)} /> : null}
    </main>
  );
}
