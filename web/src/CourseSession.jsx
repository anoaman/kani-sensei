import { useEffect, useMemo, useRef, useState } from "react";
import { toKana } from "wanakana";
import { api } from "./api.js";
import { MissExercise, StageMove, useVisibleFrame } from "./DrillParts.jsx";
import { exerciseFor } from "./exercise.js";
import InspectCard from "./InspectCard.jsx";
import { Glyph } from "./LevelPages.jsx";
import { MissHint } from "./Mnemonic.jsx";
import { SoundToggle, soundEnabled } from "./sound.jsx";
import TodayRead from "./TodayRead.jsx";

const TYPE_LABEL = { radical: "Radical", kanji: "Kanji", vocabulary: "Vocabulary", kana_vocabulary: "Vocabulary" };
const RETRY_GAP = 3;
const WIB = 7 * 3600 * 1000;
// With a mouse the first question can take the cursor; on a phone that needs a tap.
const HAS_MOUSE = window.matchMedia("(pointer: fine)").matches;

// The day's set rolls over at WIB midnight.
const wibDay = () => new Date(Date.now() + WIB).toISOString().slice(0, 10);

function leftToday() {
  const wib = new Date(Date.now() + WIB);
  const mins = 24 * 60 - (wib.getUTCHours() * 60 + wib.getUTCMinutes());
  const h = Math.floor(mins / 60);
  return h ? `${h}h ${mins % 60}m left today` : `${mins}m left today`;
}

export const MODE_INFO = {
  check: { title: "Check", verb: "Check", note: "First try decides. Clean answers go straight to Guru; misses go to Relearn." },
  relearn: { title: "Relearn", verb: "Relearn", note: "One round a day. Three clean rounds and an item is back on Guru." },
  reviews: { title: "Reviews", verb: "Review", note: "Due on real time. This is where it sticks or slips." },
  ahead: { title: "Study ahead", verb: "Study ahead", note: "Early practice. Right answers don't move items up; misses still count." },
};

function promptsFor(entry) {
  return (entry.prompts || ["meaning"]).map((prompt_type) => ({ subject_id: entry.subject_id, prompt_type }));
}

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function typeOf(item) {
  const type = item?.type || item?.object_type;
  return type === "kana_vocabulary" ? "vocabulary" : type;
}

// The easiest indexed sentence for an item, else WaniKani's first one.
function sentenceFor(card) {
  const found = card?.sightings?.examples?.[0] || card?.sentence;
  return found?.ja ? found : null;
}

// Something missed today, a word before a lone kanji; else anything from the round.
function pickSentence(cards, missed) {
  const rank = (card) => (missed.has(card.subject_id) ? 0 : 2) + (typeOf(card) === "vocabulary" ? 0 : 1);
  const card = Object.values(cards).filter(sentenceFor).sort((a, b) => rank(a) - rank(b))[0];
  return card ? { card, missed: missed.has(card.subject_id), ...sentenceFor(card) } : null;
}

function LastSentence({ pick }) {
  const [english, setEnglish] = useState(false);
  const word = pick.card.characters || "";
  // Verbs and adjectives change their ending, so fall back to the stem.
  const mark = [word, word.slice(0, -1)].find((part) => part && pick.ja.includes(part));
  const at = mark ? pick.ja.indexOf(mark) : -1;
  return (
    <div className="last-sentence">
      <p className="kicker">{pick.missed ? "One you missed, in a sentence" : "One from this round, in a sentence"}</p>
      <p className="last-ja" lang="ja">
        {at < 0 ? pick.ja : <>{pick.ja.slice(0, at)}<mark>{mark}</mark>{pick.ja.slice(at + mark.length)}</>}
      </p>
      {pick.en ? (
        english
          ? <p className="muted">{pick.en}</p>
          : <button type="button" className="text-btn" onClick={() => setEnglish(true)}>Show English</button>
      ) : null}
    </div>
  );
}

function TodayHead({ today }) {
  const { done, total, completed, streak, back } = today;
  const left = total - done;
  return (
    <header className="today-head">
      <h1>{completed ? `${left} extra to go.` : `${left} to go today.`}</h1>
      <div className="today-pips" role="img" style={{ gridTemplateColumns: `repeat(${total}, 1fr)` }} aria-label={`${done} of ${total} done`}>
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? "on" : ""} />)}
      </div>
      <p className="today-line">
        {streak ? <span className="streak">{streak}-day streak</span>
          : <span>{back ? "Been a while. Easy ones first." : completed ? "Streak starts today" : "Finish to start a streak"}</span>}
        {completed ? null : <span>{leftToday()}</span>}
      </p>
    </header>
  );
}

// `inline` is the Today screen: the first question sits on the page, and using it opens the
// full-screen drill. Both are this one component, so the input (and the keyboard) survives.
export default function CourseSession({ level, mode, daily = false, inline = false, empty = null, go, onFocus, onSettled }) {
  const [phase, setPhase] = useState("loading");
  const [items, setItems] = useState({});
  const [cards, setCards] = useState({}); // subject_id -> card, for the closing sentence
  const [missed, setMissed] = useState(() => new Set());
  const [queue, setQueue] = useState([]);
  const [typed, setTyped] = useState("");
  const [hint, setHint] = useState("");
  const [shake, setShake] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [details, setDetails] = useState(false);
  const [practice, setPractice] = useState(null); // after a miss: "on", then "done"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stats, setStats] = useState({ answered: 0, correct: 0, done: [], passed: false });
  const [today, setToday] = useState(null); // daily: { done, total, streak, completed }
  const composing = useRef(false);
  const inputRef = useRef(null);
  const goRef = useRef(null);
  const secondLook = useRef(false);

  const current = queue[0] || null;
  const item = current ? items[current.subject_id] : null;
  const type = typeOf(item);
  const isReading = current?.prompt_type === "reading";
  const drilling = phase === "quiz" && Boolean(current && item);
  const frame = useVisibleFrame(drilling && !inline);
  const exercise = useMemo(
    () => (feedback && !feedback.correct ? exerciseFor(feedback.inspect, current?.prompt_type) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feedback],
  );

  useEffect(() => {
    onFocus?.(phase === "quiz" && !inline ? "drill" : false);
    return () => onFocus?.(false);
  }, [phase, inline, onFocus]);

  useEffect(() => { onSettled?.(phase === "done" || phase === "empty"); }, [phase, onSettled]);

  useEffect(() => {
    const url = feedback?.inspect?.audio_url;
    // Audio is the reading, so it stays quiet while that half is still to come.
    const readingDone = current?.prompt_type === "reading" || feedback?.item_done;
    if (!url || !readingDone || !soundEnabled()) return undefined;
    const audio = new Audio(url);
    audio.play().catch(() => {});
    return () => {
      audio.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedback]);

  async function load() {
    setPhase("loading");
    setError("");
    secondLook.current = false;
    setStats({ answered: 0, correct: 0, done: [], passed: false });
    setFeedback(null);
    setCards({});
    setMissed(new Set());
    try {
      const data = daily ? await api.daily() : await api.courseQueue(level, mode);
      const list = data.items || [];
      if (daily) setToday(data);
      setItems(Object.fromEntries(list.map((entry) => [entry.subject_id, entry])));
      setQueue(shuffle(list.flatMap(promptsFor)));
      setPhase(list.length ? "quiz" : daily && data.total ? "done" : "empty");
    } catch (err) {
      setError(err.message || "Could not load");
      setPhase("failed");
    }
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [level, mode, daily]);

  // A phone app is resumed, not reopened: don't show yesterday's set.
  useEffect(() => {
    if (!today?.day) return undefined;
    const onShow = () => { if (document.visibilityState === "visible" && today.day !== wibDay()) load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today?.day]);

  // Leaving the drill part-way: Today picks up at the next question.
  useEffect(() => { if (inline) inputRef.current?.blur(); }, [inline]);
  useEffect(() => {
    if (inline && feedback) next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inline, feedback]);

  useEffect(() => {
    if (phase === "quiz" && !feedback && (!inline || HAS_MOUSE)) inputRef.current?.focus({ preventScroll: true });
  }, [phase, feedback, current, inline]);

  function bump() {
    setShake(true);
    window.setTimeout(() => setShake(false), 420);
  }

  async function submit(gaveUp = false) {
    if (!current || feedback || busy) return;
    const raw = isReading ? toKana((typed || "").toLowerCase()) : typed;
    const text = (raw || "").trim();
    if (!gaveUp && !text) return;
    if (inline) go("/today");
    setBusy(true);
    setError("");
    try {
      const result = await api.courseAnswer({
        subject_id: current.subject_id,
        prompt_type: current.prompt_type,
        ...(gaveUp ? { gave_up: true } : { text, second_look: secondLook.current }),
      });
      if (result.retry) {
        setHint(result.hint || "Try the other half.");
        bump();
        if (result.close) secondLook.current = true;
        const el = inputRef.current;
        if (result.close && el) {
          const n = el.value.length;
          el.focus();
          el.setSelectionRange(n, n);
        } else {
          el?.select();
        }
        return;
      }
      secondLook.current = false;
      setHint("");
      if (result.daily) setToday((prev) => ({ ...prev, ...result.daily, streak: result.daily.streak ?? prev?.streak }));
      setFeedback(result);
      if (result.inspect) setCards((prev) => ({ ...prev, [result.subject_id]: result.inspect }));
      if (!result.correct) {
        setMissed((prev) => new Set(prev).add(result.subject_id));
        bump();
        inputRef.current?.blur(); // put the phone keyboard away: there's something to read
      }
      setStats((prev) => {
        const done = result.item_done
          ? [...prev.done.filter((entry) => entry.subject_id !== result.subject_id), { ...items[current.subject_id], ...result }]
          : prev.done;
        return {
          answered: prev.answered + 1,
          correct: prev.correct + (result.correct ? 1 : 0),
          done,
          passed: prev.passed || result.level_passed,
        };
      });
    } catch (err) {
      setError(err.message || "Could not grade");
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (!feedback) return;
    const result = feedback;
    secondLook.current = false;
    setFeedback(null);
    setTyped("");
    setDetails(false);
    setPractice(null);
    let rest = queue.slice(1);
    if (!result.correct) {
      // The half stays open until it's right: bring it back in a few.
      rest.splice(Math.min(rest.length, RETRY_GAP), 0, current);
    }
    if (result.item_done) {
      setItems((prev) => ({ ...prev, [result.subject_id]: { ...prev[result.subject_id], stage: result.stage, stage_name: result.stage_name } }));
    }
    setQueue(rest);
    if (!rest.length) setPhase("done");
    // iOS only opens the keyboard from inside a tap, so this can't wait for the effect.
    else if (!inline) inputRef.current?.focus();
  }

  // The one button under the question: check, then the quick exercise after a miss, then on.
  function advance() {
    if (!feedback) submit();
    else if (exercise && !practice) setPractice("on");
    else next();
  }

  // Enter works with nothing focused too; the form and the tiles handle their own.
  useEffect(() => {
    function onKey(event) {
      if (event.key !== "Enter" || event.repeat || !feedback || event.target.closest?.("button, a, input")) return;
      event.preventDefault();
      advance();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (practice === "done") goRef.current?.focus();
  }, [practice]);

  async function addMore() {
    if (inline) go("/today");
    setPhase("loading");
    try {
      await api.dailyMore();
    } catch (err) {
      setError(err.message || "Could not add more");
      setPhase("done");
      return;
    }
    load();
  }

  const lastSentence = phase === "done" ? pickSentence(cards, missed) : null;
  const info = daily ? { title: "Today's set" } : MODE_INFO[mode] || MODE_INFO.check;
  const title = daily ? "Today's set" : `Level ${level} · ${info.title}`;
  const backTo = daily ? "dojo" : `/level/${level}`;
  const total = daily && today ? today.total : Object.keys(items).length;
  const cleared = daily && today ? today.done : stats.done.length;

  if (drilling) {
    const answer = isReading
      ? (feedback?.inspect?.readings || []).map((r) => r.reading).join(" / ")
      : (feedback?.inspect?.meanings || []).join(", ");
    const label = !feedback ? "Check" : practice === "on" ? "Skip" : exercise && !practice ? "Got it" : "Continue";
    return (
      <section className={`drill${inline ? " inline" : ""}`} ref={frame} aria-label={title}>
        {inline ? <TodayHead today={today} /> : (
        <header className="drill-bar">
          <button type="button" className="icon-btn" aria-label={daily ? "Back to Today" : `Back to level ${level}`} onClick={() => go(backTo)}>×</button>
          <div className="drill-pips" role="img" aria-label={`${cleared} of ${total} done`}>
            {Array.from({ length: total }, (_, i) => <i key={i} className={i < cleared ? "on" : ""} />)}
          </div>
          <b className="drill-count">{cleared}/{total}</b>
          <SoundToggle compact />
        </header>
        )}

        <div className={`drill-card${shake ? " shake" : ""}`}>
          <div className={`prompt-band t-${type}${isReading ? " reading" : ""}`}>
            <span>{TYPE_LABEL[type]} <b>{isReading ? "Reading" : "Meaning"}</b></span>
            {item.stage_name ? <span className="band-meta">{item.stage_name}</span> : null}
          </div>
          {practice ? (
            <MissExercise exercise={exercise} card={feedback.inspect} item={item} onDone={() => setPractice("done")} />
          ) : (
            <>
              <div className={`drill-glyph${feedback ? (feedback.correct ? " ok" : " small") : ""}`} style={{ "--n": Math.max(1, [...(item.characters || "・")].length) }}>
                <Glyph item={item} className="chars" />
              </div>
              {error ? <div className="error">{error}</div> : null}
              {hint && !feedback ? <p className="drill-hint" role="status">{hint}</p> : null}
              {feedback ? (
                <div className={`verdict-box ${feedback.correct ? "ok" : "nope"}`} role="status">
                  <p className="verdict-answer" lang={isReading ? "ja" : "en"}>{answer}</p>
                  {feedback.submitted && (!feedback.correct || feedback.almost) ? (
                    <p className="meta">{feedback.almost ? "Close enough. " : ""}You typed {feedback.submitted}</p>
                  ) : null}
                  {feedback.correct && !feedback.item_done ? <p className="meta">{isReading ? "Meaning" : "Reading"} still to come.</p> : null}
                  {!feedback.correct && feedback.inspect ? <MissHint card={feedback.inspect} promptType={current.prompt_type} parts /> : null}
                  {!feedback.correct ? <p className="meta">Comes back in a few. The miss counts.</p> : null}
                  {feedback.item_done ? <StageMove result={feedback} /> : null}
                  {feedback.level_passed ? <p className="unlock-note">Level {item.level} passed.</p> : null}
                  {details && feedback.inspect ? <InspectCard card={feedback.inspect} showEnglish={!feedback.correct} /> : null}
                </div>
              ) : null}
            </>
          )}
        </div>

        <form
          className={`drill-dock${feedback && !feedback.correct ? " no-input" : ""}`}
          onSubmit={(event) => { event.preventDefault(); if (!composing.current) advance(); }}
        >
          {/* One input for the whole set: swapping it would close the phone keyboard between questions. */}
          <input
            ref={inputRef}
            value={typed}
            lang={isReading ? "ja" : "en"}
            className={`${isReading ? "answer-reading" : "answer-meaning"}${feedback?.correct ? " ok" : ""}`}
            aria-label={isReading ? "Reading" : "Meaning"}
            placeholder={isReading ? "答え" : "Meaning"}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint={feedback ? "next" : "go"}
            tabIndex={feedback && !feedback.correct ? -1 : 0}
            onFocus={() => { if (inline && !HAS_MOUSE) go("/today"); }}
            onKeyDown={(event) => { if (event.key === "Enter" && event.repeat) event.preventDefault(); }}
            onChange={(event) => {
              if (feedback || busy) return;
              const value = event.target.value;
              setTyped(isReading && !composing.current ? toKana(value.toLowerCase(), { IMEMode: true }) : value);
              if (hint) setHint("");
            }}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; }}
          />
          <button
            ref={goRef}
            className={practice === "on" ? "ghost-btn" : "primary-btn"}
            type="submit"
            onMouseDown={(event) => event.preventDefault()} // keep the input, and the keyboard, where they are
            disabled={!feedback && (busy || !typed.trim())}
          >
            {label}
          </button>
          <div className="drill-foot">
            {!feedback ? (
              <button type="button" className="text-btn" onMouseDown={(event) => event.preventDefault()} onClick={() => submit(true)} disabled={busy}>I don’t know</button>
            ) : feedback.inspect && !practice ? (
              <button type="button" className="text-btn" onClick={() => setDetails(!details)}>{details ? "Hide details" : "Item details"}</button>
            ) : null}
          </div>
        </form>
      </section>
    );
  }

  return (
    <section className={inline ? "today-rest" : "panel focus-panel"}>
      {phase === "done" || inline ? null : (
        <div className="section-head level-head">
          <div>
            <button className="quiet-link" onClick={() => go(backTo)}>{daily ? "← Today" : `← Level ${level}`}</button>
            <h2>{title}</h2>
          </div>
        </div>
      )}
      {error ? <div className="error">{error}</div> : null}

      {phase === "loading" ? <p className="muted">Loading…</p> : null}
      {phase === "failed" ? <button className="primary-btn" onClick={load}>Try again</button> : null}

      {phase === "empty" ? empty || (
        <div className="surface">
          <p>Nothing in {info.title.toLowerCase()} on this level right now.</p>
          <button className="primary-btn" onClick={() => go(`/level/${level}`)}>Back to level {level}</button>
        </div>
      ) : null}

      {phase === "done" ? (
        <div className="finish">
          <h1>{daily ? "Done for today." : `${info.title} done.`}</h1>
          <p className="finish-line">
            {daily && today ? <span className="streak">{today.streak || 1}-day streak</span> : null}
            {stats.answered && !inline ? <span>{Math.round((stats.correct / stats.answered) * 100)}% of answers right</span> : null}
          </p>
          {inline ? null : (
            <>
              <div className="glyph-row">
                {stats.done.map((done) => (
                  <span key={done.subject_id} className={`glyph-chip t-${typeOf(done)}`}>
                    <Glyph item={done} className="glyph" />
                    <span className="meta">{done.stage_name}</span>
                  </span>
                ))}
              </div>
              {stats.passed ? <p className="unlock-note">{level ? `Level ${level}` : "Level"} passed.</p> : null}
              {lastSentence ? <LastSentence pick={lastSentence} /> : null}
            </>
          )}
          {daily ? <TodayRead go={go} /> : null}
          <div className="reveal-actions">
            {daily ? (
              <>
                {inline ? null : <button className="primary-btn" onClick={() => go("dojo")}>Done</button>}
                {today?.more ? <button className="ghost-btn" onClick={addMore}>5 more</button> : null}
              </>
            ) : (
              <>
                <button className="primary-btn" onClick={() => go(`/level/${level}/continue`)}>Keep going</button>
                <button className="ghost-btn" onClick={() => go(`/level/${level}`)}>Back to level {level}</button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
