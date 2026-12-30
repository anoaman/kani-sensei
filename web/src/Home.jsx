import { useEffect, useRef, useState } from "react";
import { toKana } from "wanakana";
import { api } from "./api.js";
import { InspectDrawer } from "./InspectCard.jsx";
import KanjiField from "./KanjiField.jsx";

// Time until the day's set rolls over at WIB midnight.
function leftToday() {
  const wib = new Date(Date.now() + 7 * 3600 * 1000);
  const mins = 24 * 60 - (wib.getUTCHours() * 60 + wib.getUTCMinutes());
  const h = Math.floor(mins / 60);
  return h ? `${h}h ${mins % 60}m left today` : `${mins}m left today`;
}

export function TodayRead({ go }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    api.readIndex().then(setInfo).catch(() => setInfo(null));
  }, []);
  if (!info?.catalog_ready || info.daily?.empty) return null;
  const done = Boolean(info.daily?.finished);
  return (
    <button type="button" className={`today-read${done ? " done" : ""}`} onClick={() => go("/read/today")}>
      <strong>Today's read</strong>
      <span>{done ? "Finished" : "A short read from today's set"}</span>
    </button>
  );
}

function TodayTarget({ today, go }) {
  const { done, total, completed, streak } = today;
  const left = total - done;
  const [busy, setBusy] = useState(false);

  async function addMore() {
    setBusy(true);
    try {
      await api.dailyMore();
      go("/today");
    } catch {
      setBusy(false);
    }
  }

  return (
    <div className={`today-target${completed ? " complete" : ""}`}>
      <h1>{!left ? "Done for today." : completed ? `${left} extra to go.` : `${left} to go today.`}</h1>
      <div className="today-pips" role="img" style={{ gridTemplateColumns: `repeat(${total}, 1fr)` }} aria-label={`${done} of ${total} done`}>
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? "on" : ""} />)}
      </div>
      <p className="today-line">
        {streak ? <span className="streak">{streak}-day streak</span> : <span>{completed ? "Streak starts today" : "Finish to start a streak"}</span>}
        {completed ? null : <span>{leftToday()}</span>}
      </p>
      {left ? (
        <button className="go-btn wide" onClick={() => go("/today")}>
          {completed ? "Do the extras" : done ? "Carry on" : "Start"}
        </button>
      ) : null}
      {completed ? <TodayRead go={go} /> : null}
      {!left && today.more ? <button className="ghost-btn" onClick={addMore} disabled={busy}>5 more</button> : null}
    </div>
  );
}

function pickNext(levels) {
  const started = levels.filter((level) => level.started);
  for (const mode of ["reviews", "relearn", "check"]) {
    const hit = started.find((level) => level[mode] > 0);
    if (hit) return { level: hit.level, mode };
  }
  const fresh = levels.find((level) => !level.started);
  return fresh ? { level: fresh.level, mode: null } : null;
}

// Five typed questions, misses come back. Used by the phone gate;
// `done` replaces the default finish screen. A drill carrying
// `question_seconds` is timed: `onSeen(question)` starts the server's clock
// and returns what's left on it.
export function QuickQuiz({ kicker, meta, start, onFinished, onSeen, done, autoFocus = false }) {
  const [session, setSession] = useState(null);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [hint, setHint] = useState("");
  const [score, setScore] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deadline, setDeadline] = useState(null);
  const [left, setLeft] = useState(null);
  const composing = useRef(false);
  const timedOut = useRef(null);
  const inputRef = useRef(null);
  // Don't grab focus (and pop a phone keyboard) until the quiz is in use.
  const engaged = useRef(autoFocus);
  const reported = useRef(false);
  const question = session?.questions?.[index];
  const isReading = question?.prompt_type === "reading";
  const finished = session && index >= session.questions.length;
  const offset = session?.answered || 0; // a resumed gate picks up mid-way
  const limit = session?.question_seconds || null;

  async function begin() {
    setBusy(true);
    setError("");
    try {
      const drill = await start();
      reported.current = false;
      setSession(drill);
      setIndex(0);
      setScore(drill.first_try_correct || 0);
      setFeedback(null);
      setTyped("");
    } catch (err) {
      setError(err.message || "Could not start");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { begin(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => {
    if (finished && !reported.current) {
      reported.current = true;
      onFinished?.(session);
    }
  }, [finished, session, onFinished]);
  useEffect(() => {
    if (engaged.current && question && !feedback) inputRef.current?.focus({ preventScroll: true });
  }, [question, feedback]);

  // Timed drills: the server starts the clock when a question first shows.
  useEffect(() => {
    setDeadline(null);
    setLeft(null);
    if (!question || feedback || !limit || !onSeen) return undefined;
    let live = true;
    onSeen(question)
      .then((res) => { if (live) setDeadline(Date.now() + (res?.seconds_left ?? limit) * 1000); })
      .catch(() => { if (live) setDeadline(Date.now() + limit * 1000); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, Boolean(feedback), limit]);

  useEffect(() => {
    if (!deadline || feedback) return undefined;
    const tick = () => {
      const ms = deadline - Date.now();
      setLeft(Math.max(0, ms));
      if (ms <= 0 && !busy && timedOut.current !== question?.id) {
        timedOut.current = question?.id;
        answer({ gave_up: true });
      }
    };
    tick();
    const id = setInterval(tick, 200);
    // Switching apps to look it up doesn't pause anything.
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  });

  async function submit(event) {
    event?.preventDefault();
    if (!question || feedback || busy) return;
    const text = (isReading ? toKana(typed.toLowerCase()) : typed).trim();
    if (!text) return;
    engaged.current = true;
    await answer({ text });
  }

  async function answer(body) {
    setBusy(true);
    try {
      const result = await api.answerDrill({ session_id: session.session_id, question_id: question.id, ...body });
      if (result.retry) {
        setHint(result.hint);
        if (result.close) {
          const el = inputRef.current;
          if (el) {
            const n = el.value.length;
            el.focus();
            el.setSelectionRange(n, n);
          }
        }
        return;
      }
      setHint("");
      setFeedback(result);
      if (result.score) setScore(result.score.correct); // first-try, from the server
      if (result.requeued) {
        setSession((prev) => ({ ...prev, questions: [...prev.questions, { ...result.requeued, prompt_text: question.prompt_text }] }));
      }
    } catch (err) {
      setError(err.message || "Could not grade");
    } finally {
      setBusy(false);
    }
  }

  function next() {
    const over = feedback?.failed;
    setFeedback(null);
    setTyped("");
    // A capped quiz that can no longer pass ends right here.
    setIndex((value) => (over ? session.questions.length : value + 1));
  }

  useEffect(() => {
    if (!feedback) return undefined;
    const onKey = (event) => {
      if (event.key === "Enter" && !event.repeat) {
        event.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="warmup">
      <div className="warmup-head">
        <p className="kicker">{kicker}</p>
        <span>{meta}</span>
      </div>
      {error ? <p className="drill-hint">{error}</p> : null}
      {!session ? <div className="warmup-glyph dim" lang="ja">…</div> : finished && done ? done(score, session) : finished ? (
        <div className="warmup-done">
          <div className="warmup-glyph" lang="ja">{score >= 4 ? "良" : score >= 2 ? "可" : "再"}</div>
          <p>{score} of {session.questions.length} right. {score >= 4 ? "Still in there." : "Some of it is waiting for you."}</p>
          <button className="ghost-btn" onClick={begin} disabled={busy}>Another five</button>
        </div>
      ) : question ? (
        <>
          <div className={`warmup-band ${isReading ? "reading" : ""}`}>
            {question.object_type === "kanji" ? "Kanji" : question.object_type === "radical" ? "Radical" : "Vocabulary"} <b>{isReading ? "reading" : "meaning"}</b>
            <span>{offset + index + 1}/{offset + session.questions.length}</span>
          </div>
          {limit && !feedback && left != null ? (
            <div className={`quiz-timer${left < 5000 ? " low" : ""}`} aria-label={`${Math.ceil(left / 1000)} seconds left`}>
              <i style={{ width: `${Math.min(100, (left / (limit * 1000)) * 100)}%` }} />
            </div>
          ) : null}
          <div className={`warmup-glyph ${feedback ? (feedback.correct ? "ok" : "nope") : ""}`} lang="ja" key={question.id}>
            {question.characters}
          </div>
          {!feedback ? (
            <form onSubmit={submit} className="warmup-form">
              <input
                ref={inputRef}
                value={typed}
                lang={isReading ? "ja" : "en"}
                className={isReading ? "answer-reading" : "answer-meaning"}
                placeholder={isReading ? "答え" : "Meaning"}
                autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                onChange={(event) => {
                  const value = event.target.value;
                  setTyped(isReading && !composing.current ? toKana(value.toLowerCase(), { IMEMode: true }) : value);
                  if (hint) setHint("");
                }}
                onCompositionStart={() => { composing.current = true; }}
                onCompositionEnd={() => { composing.current = false; }}
              />
            </form>
          ) : (
            <div className="warmup-answer">
              <strong>{feedback.correct ? (feedback.almost ? "Close enough." : "Yes.") : feedback.timed_out || feedback.gave_up ? "Out of time. It was" : "It was"}</strong>{" "}
              {isReading
                ? (feedback.reveal?.readings || []).join(" / ")
                : feedback.reveal?.meaning || feedback.correct_answer}
              <button className="text-btn" onClick={next}>Next <kbd>Enter</kbd></button>
            </div>
          )}
          {hint ? <p className="drill-hint">{hint}</p> : null}
        </>
      ) : null}
    </div>
  );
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
              kind: "recall",
              go: 1,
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

export default function Home({ go }) {
  const [levels, setLevels] = useState(null);
  const [sky, setSky] = useState(null);
  const [today, setToday] = useState(undefined); // null: could not load
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.levels(), api.sky()])
      .then(([levelData, skyData]) => {
        setLevels(levelData.levels);
        setSky(skyData.levels);
      })
      .catch((err) => setError(err.message || "Could not load"));
    api.daily(true).then(setToday).catch(() => setToday(null));
  }, []);

  if (error) return <div className="error global-error">{error}</div>;
  if (!levels || !sky || today === undefined) return <div className="home-loading" lang="ja">おかえり</div>;

  const next = pickNext(levels);
  return (
    <main className="home">
      <div className="home-welcome">
        <p className="home-hello"><span lang="ja">おかえり</span>, Kibz</p>
        {today?.total ? <TodayTarget today={today} go={go} /> : (
          <div className="today-target">
            <h1>Nothing due today.</h1>
            {next ? (
              <button className="go-btn wide" onClick={() => go(next.mode ? `/level/${next.level}/${next.mode}` : `/level/${next.level}`)}>
                {next.mode ? `Continue level ${next.level}` : `Start level ${next.level}`}
              </button>
            ) : null}
          </div>
        )}
      </div>
      <KanjiField sky={sky} onOpenLevel={(level) => go(`/level/${level}`)} />
    </main>
  );
}
