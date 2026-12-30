import { useEffect, useRef, useState } from "react";
import { toKana } from "wanakana";
import { api } from "./api.js";
import InspectCard from "./InspectCard.jsx";
import { Glyph } from "./LevelPages.jsx";
import { MissHint, Mnemonic } from "./Mnemonic.jsx";
import { SoundToggle, soundEnabled } from "./sound.jsx";

const TYPE_LABEL = { radical: "Radical", kanji: "Kanji", vocabulary: "Vocabulary", kana_vocabulary: "Vocabulary" };
const RETRY_GAP = 3;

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

export default function CourseSession({ level, mode, daily = false, go, onFocus }) {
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stats, setStats] = useState({ answered: 0, correct: 0, done: [], passed: false });
  const [today, setToday] = useState(null); // daily: { done, total, streak, completed }
  const composing = useRef(false);
  const inputRef = useRef(null);
  const secondLook = useRef(false);

  const current = queue[0] || null;
  const item = current ? items[current.subject_id] : null;
  const type = typeOf(item);
  const isReading = current?.prompt_type === "reading";

  useEffect(() => {
    onFocus?.(phase === "quiz");
    return () => onFocus?.(false);
  }, [phase, onFocus]);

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
      if (daily) setToday({ done: data.done, total: data.total, streak: data.streak, completed: data.completed, more: data.more });
      setItems(Object.fromEntries(list.map((entry) => [entry.subject_id, entry])));
      setQueue(shuffle(list.flatMap(promptsFor)));
      setPhase(list.length ? "quiz" : daily && data.total ? "done" : "empty");
    } catch (err) {
      setError(err.message || "Could not load");
      setPhase("empty");
    }
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [level, mode, daily]);

  useEffect(() => {
    if (phase === "quiz" && !feedback && inputRef.current) inputRef.current.focus();
  }, [phase, feedback, current]);

  function bump() {
    setShake(true);
    window.setTimeout(() => setShake(false), 420);
  }

  async function submit(gaveUp = false) {
    if (!current || feedback || busy) return;
    const raw = isReading ? toKana((typed || "").toLowerCase()) : typed;
    const text = (raw || "").trim();
    if (!gaveUp && !text) return;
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
  }

  useEffect(() => {
    function onKey(event) {
      if (composing.current || event.repeat) return;
      if (phase === "quiz" && feedback && event.key === "Enter") {
        event.preventDefault();
        next();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function addMore() {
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
  const remaining = new Set(queue.map((q) => q.subject_id)).size;

  return (
    <section className="panel focus-panel">
      <div className="section-head level-head">
        <div>
          <button className="quiet-link" onClick={() => go(backTo)}>{daily ? "← Home" : `← Level ${level}`}</button>
          <h2>{title}</h2>
        </div>
        {phase === "quiz" ? (
          <div className="muted session-tools">
            <span>
              {daily && today ? <><b>{today.done}/{today.total}</b> today · </> : null}
              {remaining} {remaining === 1 ? "item" : "items"} left · {stats.correct}/{stats.answered} correct
            </span>
            <SoundToggle />
          </div>
        ) : null}
      </div>
      {error ? <div className="error">{error}</div> : null}

      {phase === "loading" ? <p className="muted">Loading…</p> : null}

      {phase === "empty" ? (
        <div className="surface">
          <p>{daily ? "Nothing is due right now. Start a level to fill today's set." : `Nothing in ${info.title.toLowerCase()} on this level right now.`}</p>
          <button className="primary-btn" onClick={() => go(daily ? "/levels" : `/level/${level}`)}>{daily ? "Pick a level" : `Back to level ${level}`}</button>
        </div>
      ) : null}

      {phase === "quiz" && current && item ? (
        <div className={`quiz-stage surface ${shake ? "shake" : ""}`}>
          <div className={`prompt-band t-${type}${isReading ? " reading" : ""}`}>
            <span>{TYPE_LABEL[type]} <b>{isReading ? "Reading" : "Meaning"}</b></span>
            {item.stage_name ? <span className="band-meta">{item.stage_name}</span> : null}
          </div>
          <div className="prompt"><Glyph item={item} className="chars" /></div>

          {!feedback ? (
            <form className="recall-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
              <input
                ref={inputRef}
                value={typed}
                lang={isReading ? "ja" : "en"}
                className={isReading ? "answer-reading" : "answer-meaning"}
                placeholder={isReading ? "答え" : "Your response"}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                disabled={busy}
                onChange={(event) => {
                  const value = event.target.value;
                  setTyped(isReading && !composing.current ? toKana(value.toLowerCase(), { IMEMode: true }) : value);
                  if (hint) setHint("");
                }}
                onCompositionStart={() => { composing.current = true; }}
                onCompositionEnd={() => { composing.current = false; }}
              />
              <button className="primary-btn" type="submit" disabled={busy || !typed.trim()}>Check</button>
            </form>
          ) : null}
          {hint && !feedback ? <p className="drill-hint">{hint}</p> : null}

          {!feedback ? (
            <button type="button" className="text-btn" onClick={() => submit(true)} disabled={busy}>I don’t know</button>
          ) : (
            <div className={`reveal ${feedback.correct ? "ok" : "nope"}`}>
              <strong>
                {feedback.correct
                  ? feedback.almost ? "Close enough. Watch the spelling." : "Correct."
                  : feedback.gave_up ? "Here it is." : "Not quite."}
              </strong>{" "}
              {isReading
                ? (feedback.inspect?.readings || []).map((r) => r.reading).join(" / ")
                : (feedback.inspect?.meanings || []).join(", ")}
              {feedback.submitted && (!feedback.correct || feedback.almost) ? <div className="meta">You said {feedback.submitted}</div> : null}
              {!feedback.correct && feedback.inspect ? (
                <MissHint card={feedback.inspect} promptType={current.prompt_type} parts />
              ) : null}
              {!feedback.correct ? (
                <div className="meta">It comes back in a few. This miss counts.</div>
              ) : null}
              {feedback.item_done && feedback.stage_name ? (
                <div className={`stage-change ${feedback.stage < feedback.previous_stage || (feedback.mode === "check" && feedback.stage < 5) ? "down" : feedback.stage === feedback.previous_stage ? "" : "up"}`}>
                  {feedback.mode === "check" && feedback.stage < 5
                    ? `→ ${feedback.stage_name}`
                    : feedback.stage === feedback.previous_stage
                      ? `Held at ${feedback.stage_name}`
                      : `${feedback.stage < feedback.previous_stage ? "↓" : "↑"} ${feedback.stage_name}`}
                  {feedback.next_review_at ? ` · next round ${new Date(feedback.next_review_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}
                </div>
              ) : null}
              {feedback.level_passed ? <div className="unlock-note">Level {item.level} passed.</div> : null}
              {details && feedback.inspect ? <InspectCard card={feedback.inspect} showEnglish={!feedback.correct} /> : null}
              <div className="reveal-actions">
                <button className="primary-btn" onClick={next}>Continue <kbd>Enter</kbd></button>
                {feedback.inspect ? <button className="ghost-btn" onClick={() => setDetails(!details)}>{details ? "Hide details" : "Item details"}</button> : null}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {phase === "done" ? (
        <div className="quiz-stage surface">
          <p className="kicker">{info.title} done</p>
          {daily && today ? (
            <p className="daily-done">
              <b>{today.total}/{today.total}</b> today · <span className="streak">{today.streak || 1}-day streak</span>
            </p>
          ) : null}
          {daily && !stats.answered ? <h3>Already done today. Same time tomorrow.</h3> : <h3>
            {stats.done.length} items · {stats.answered ? Math.round((stats.correct / stats.answered) * 100) : 0}% of answers right.
          </h3>}
          <div className="glyph-row">
            {stats.done.map((done) => (
              <span key={done.subject_id} className={`glyph-chip ${done.stage < done.previous_stage || (done.mode === "check" && done.stage < 5) ? "down" : "up"}`}>
                <span className="glyph" lang="ja">{done.characters || "・"}</span>
                <span className="meta">{done.stage_name}</span>
              </span>
            ))}
          </div>
          {stats.passed ? <p className="unlock-note">{level ? `Level ${level}` : "Level"} passed.</p> : null}
          {lastSentence ? <LastSentence pick={lastSentence} /> : null}
          <div className="reveal-actions">
            {daily ? (
              <>
                <button className="primary-btn" onClick={() => go("dojo")}>Home</button>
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
