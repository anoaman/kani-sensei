import { useEffect, useState } from "react";
import { api } from "./api.js";
import { InspectDrawer } from "./InspectCard.jsx";
import Sky from "./Sky.jsx";

const GROUPS = [
  ["radical", "Radicals"],
  ["kanji", "Kanji"],
  ["vocabulary", "Vocabulary"],
];

const BUCKET_LABEL = {
  unchecked: "Unchecked",
  relearn: "Relearn",
  guru: "Guru",
  master: "Master",
  enlightened: "Enlightened",
  burned: "Burned",
};

export function Glyph({ item, className = "" }) {
  if (item?.characters) return <span className={className} lang="ja">{item.characters}</span>;
  if (item?.image_url) return <img className={`${className} glyph-img`} src={item.image_url} alt={item.meaning || "radical"} />;
  return <span className={className}>・</span>;
}

export function whenLabel(iso) {
  if (!iso) return null;
  const at = new Date(iso);
  const diff = at.getTime() - Date.now();
  if (diff <= 0) return "now";
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.round((diff % 3600000) / 60000);
  if (hours < 24) return hours ? `in ${hours}h ${minutes}m` : `in ${minutes}m`;
  return at.toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

function LevelCard({ level, go }) {
  const due = level.reviews ? `${level.reviews} due` : level.relearn ? `${level.relearn} to relearn` : level.check ? `${level.check} to check` : "";
  return (
    <button className={`level-card${level.passed ? " passed" : ""}`} onClick={() => go(`/level/${level.level}`)}>
      <span className="level-num">{level.level}</span>
      <span className="level-status">
        {level.passed ? "Passed" : level.started ? <><b>{level.known} of {level.total} back</b>{due ? <span>{due}</span> : null}</> : `${level.total} items`}
      </span>
      {level.started ? <span className="side-bar"><i style={{ width: `${(level.known / level.total) * 100}%` }} /></span> : null}
    </button>
  );
}

export function LevelIndex({ go }) {
  const [levels, setLevels] = useState(null);
  const [sky, setSky] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.levels().then((data) => setLevels(data.levels)).catch((err) => setError(err.message));
    api.sky().then((data) => setSky(data.levels)).catch(() => {});
  }, []);
  const started = (levels || []).filter((level) => level.started);
  const waiting = (levels || []).filter((level) => !level.started);
  const [next, ...later] = waiting;
  const reached = new Set(started.map((level) => level.level));
  return (
    <section className="panel">
      <div className="section-head"><h2>Levels</h2></div>
      {error ? <div className="error">{error}</div> : null}
      {!levels ? (error ? null : <p className="muted">Loading…</p>) : (
        <>
          <div className="level-grid open">{started.map((level) => <LevelCard key={level.level} level={level} go={go} />)}</div>
          {next ? (
            <>
              <h3 className="level-next">Next</h3>
              <div className="level-grid open"><LevelCard level={next} go={go} /></div>
            </>
          ) : null}
          {later.length ? (
            <details className="fold">
              <summary>Later levels <span>{later.length}</span></summary>
              <div className="level-grid">{later.map((level) => <LevelCard key={level.level} level={level} go={go} />)}</div>
            </details>
          ) : null}
          {sky && started.length ? <Sky sky={sky.filter((level) => reached.has(level.level))} levels={levels} go={go} /> : null}
        </>
      )}
    </section>
  );
}

const MODE_BUTTONS = [
  ["check", "Check"],
  ["relearn", "Relearn"],
  ["reviews", "Reviews"],
  ["ahead", "Study ahead"],
];

function CourseBox({ level, course, onStart, busy, go }) {
  if (!course.started) {
    return (
      <div className="course-box">
        <div>
          <h3>Start level {level} from where your memory is.</h3>
          <p className="muted">
            A quick check of every item first. What you still know goes straight to Guru. The rest comes back over
            three clean rounds, one a day.
          </p>
        </div>
        <button className="go-btn" onClick={onStart} disabled={busy}>{busy ? "Setting up…" : `Start level ${level}`}</button>
      </div>
    );
  }
  const pct = course.total ? Math.min(100, (course.known / course.total) * 100) : 0;
  const next = whenLabel(course.next_review_at);
  const others = MODE_BUTTONS.filter(([id]) => course[id] && id !== course.next_mode);
  return (
    <div className="course-box">
      <div className="course-progress">
        <strong>{course.known}<small>of {course.total} back</small></strong>
        <span className="side-bar"><i style={{ width: `${pct}%` }} /></span>
        <p className="muted">
          {course.passed_at ? "Level passed" : `${course.kanji_guru} of ${course.kanji_needed} kanji to pass`}
          {!course.next_mode && next ? ` · next round ${next}` : ""}
        </p>
      </div>
      <div className="course-actions">
        <button className="go-btn wide-btn" disabled={!course.next_mode} onClick={() => go(`/level/${level}/${course.next_mode}`)}>
          {course.next_mode ? `${MODE_BUTTONS.find(([id]) => id === course.next_mode)[1]} · ${course[course.next_mode]}` : "All caught up"}
        </button>
        {others.length ? (
          <div className="mode-row">
            {others.map(([id, label]) => (
              <button key={id} className="ghost-btn" onClick={() => go(`/level/${level}/${id}`)}>{label} · {course[id]}</button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Tile({ item, onOpen }) {
  return (
    <button
      className={`item-tile t-${item.type}${item.bucket ? ` b-${item.bucket}` : ""}`}
      onClick={() => onOpen(item.subject_id)}
      title={item.in_course ? item.stage_name || BUCKET_LABEL[item.bucket] : "Not in a course"}
    >
      <Glyph item={item} className="tile-glyph" />
      <span className="tile-text">
        {item.reading ? <span className="tile-reading" lang="ja">{item.reading}</span> : null}
        <span className="tile-meaning">{item.meaning}</span>
      </span>
      {item.in_course ? (
        <span className="tile-stage">{item.bucket === "relearn" ? item.stage_name : BUCKET_LABEL[item.bucket]}</span>
      ) : null}
    </button>
  );
}

const TYPE_FIRST = { kanji: 0, vocabulary: 1, radical: 2 };

// Weak things in the open, kanji first because they pass the level. The rest folds away.
function LevelItems({ groups, started, onOpen }) {
  if (!started) {
    return GROUPS.filter(([type]) => groups[type]?.length).map(([type, label]) => (
      <details key={type} className="fold" open={type === "kanji"}>
        <summary>{label} <span>{groups[type].length}</span></summary>
        <div className="item-grid">{groups[type].map((item) => <Tile key={item.subject_id} item={item} onOpen={onOpen} />)}</div>
      </details>
    ));
  }
  const all = Object.values(groups).flat();
  const weak = all.filter((item) => (item.stage ?? 0) < 5)
    .sort((a, b) => TYPE_FIRST[a.type] - TYPE_FIRST[b.type] || (b.stage || 0) - (a.stage || 0));
  const known = all.filter((item) => (item.stage ?? 0) >= 5);
  return (
    <>
      {weak.length ? (
        <div className="item-group">
          <h3 className="group-title">Needs work <span>{weak.length}</span></h3>
          <div className="item-grid">{weak.map((item) => <Tile key={item.subject_id} item={item} onOpen={onOpen} />)}</div>
        </div>
      ) : null}
      {known.length ? (
        <details className="fold">
          <summary>You know these <span>{known.length}</span></summary>
          <div className="item-grid">{known.map((item) => <Tile key={item.subject_id} item={item} onOpen={onOpen} />)}</div>
        </details>
      ) : null}
    </>
  );
}

export function LevelPage({ level, go }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);

  function load() {
    setError("");
    api.courseLevel(level).then(setData).catch((err) => setError(err.message));
  }
  useEffect(load, [level]);

  async function start() {
    if (data?.course?.started && !window.confirm(`Restart level ${level}? All course progress on this level goes back to zero.`)) return;
    setBusy(true);
    try {
      setData(await api.startCourse(level));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="section-head level-head">
        <div>
          <button className="quiet-link" onClick={() => go("/levels")}>← Levels</button>
          <h2>Level {level}</h2>
        </div>
        <div className="level-nav">
          {level > 1 ? <button className="ghost-btn" aria-label={`Level ${level - 1}`} onClick={() => go(`/level/${level - 1}`)}>← {level - 1}</button> : null}
          {level < 60 ? <button className="ghost-btn" aria-label={`Level ${level + 1}`} onClick={() => go(`/level/${level + 1}`)}>{level + 1} →</button> : null}
        </div>
      </div>
      {error ? <div className="error">{error}</div> : null}
      {!data ? <p className="muted">Loading…</p> : (
        <>
          <CourseBox level={level} course={data.course} onStart={start} busy={busy} go={go} />
          <LevelItems groups={data.groups} started={data.course.started} onOpen={setOpen} />
          <details className="fold">
            <summary>More</summary>
            <div className="fold-actions">
              <button className="ghost-btn" onClick={() => go(`/read/level/${level}`)}>Read this level</button>
              <button className="ghost-btn" onClick={() => go(`/level/${level}/web`)}>Kanji web</button>
              <button className="ghost-btn" onClick={() => go(`/session?min=${level}&max=${level}&count=10&types=radical,kanji,vocabulary&pool=decay&go=1`)}>Practice 10</button>
              {data.course.started ? <button className="ghost-btn" onClick={start} disabled={busy}>Restart level</button> : null}
            </div>
          </details>
        </>
      )}
      <InspectDrawer subjectId={open} onClose={() => setOpen(null)} />
    </section>
  );
}
