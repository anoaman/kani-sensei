import { useEffect, useState } from "react";
import { api } from "./api.js";
import TodayRead from "./TodayRead.jsx";

export function CatalogNote() {
  return (
    <div className="error">
      Readings need the full WaniKani catalog and its sentence index. Run the catalog sync once
      (<code>POST /api/sync?scope=catalog</code> with the <code>X-Cron-Secret</code> header), then reload.
    </div>
  );
}

function StoryButton({ story, go }) {
  const done = story.pages > 0 && story.finished === story.pages;
  const known = story.known?.total ? `You know ${Math.round(story.known.ratio * 100)}%` : "";
  return (
    <button type="button" className={`read-story${done ? " done" : ""}`} onClick={() => go(`/read/story/${story.band}`)}>
      <strong>{story.title}</strong>
      <span>
        Levels {story.band}–{story.top}
        {done ? " · finished" : story.pages ? ` · ${story.finished} of ${story.pages} pages` : ""}{known ? ` · ${known}` : ""}
      </span>
    </button>
  );
}

function LevelButton({ level, go }) {
  const done = level.passages > 0 && level.finished === level.passages;
  return (
    <button
      type="button"
      className={`read-level${done ? " done" : ""}`}
      onClick={() => go(`/read/level/${level.level}`)}
      aria-label={`Level ${level.level}${done ? ", finished" : ""}`}
    >
      <b>{level.level}</b>
      <i style={{ width: `${Math.round((level.coverage || 0) * 100)}%` }} />
      {done ? <em>✓</em> : null}
    </button>
  );
}

export default function ReadIndex({ go }) {
  const [data, setData] = useState(null);
  const [reached, setReached] = useState(null); // highest level restarted so far
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.readIndex()
      .then(setData)
      .catch((err) => {
        if (err.status === 409) setMissing(true);
        else setError(err.message || "Could not load readings");
      });
    api.levels()
      .then(({ levels }) => setReached(Math.max(1, ...levels.filter((level) => level.started).map((level) => level.level))))
      .catch(() => setReached(60)); // can't tell: show everything
  }, []);

  async function paste(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api.readCustom({ text });
      go(`/read/p/${encodeURIComponent(result.id)}`);
    } catch (err) {
      setError(err.data?.error || err.message || "Could not open that text");
      setBusy(false);
    }
  }

  const ready = data && reached != null;
  const stories = ready ? data.stories || [] : [];
  const laterStories = stories.filter((story) => story.band > reached);
  const laterLevels = ready ? data.levels.filter((level) => level.level > reached) : [];

  return (
    <section className="panel read">
      <div className="section-head"><h2>Read</h2></div>
      {missing ? <CatalogNote /> : null}
      {error ? <div className="error">{error}</div> : null}
      {!ready && !missing && !error ? <p className="muted">Loading…</p> : null}
      {ready ? (
        <>
          <TodayRead go={go} />
          <button type="button" className="today-read" onClick={() => go("/read/feed")}>
            <strong>One new word at a time</strong>
            <span>Sentences you can almost read</span>
          </button>

          <h3 className="read-h">Stories</h3>
          <div className="read-story-grid">
            {stories.filter((story) => story.band <= reached).map((story) => <StoryButton key={story.band} story={story} go={go} />)}
          </div>

          <h3 className="read-h">By level</h3>
          <div className="read-levels">
            {data.levels.filter((level) => level.level <= reached).map((level) => <LevelButton key={level.level} level={level} go={go} />)}
          </div>

          {laterStories.length || laterLevels.length ? (
            <details className="fold">
              <summary>Further ahead</summary>
              <div className="read-story-grid">{laterStories.map((story) => <StoryButton key={story.band} story={story} go={go} />)}</div>
              <div className="read-levels">{laterLevels.map((level) => <LevelButton key={level.level} level={level} go={go} />)}</div>
            </details>
          ) : null}
          <details className="fold">
            <summary>Read your own text</summary>
            <form className="read-paste" onSubmit={paste}>
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={2000}
                rows={4}
                placeholder="NHK Easy, a lyric, a line from a book…"
                aria-label="Japanese text to read"
              />
              <div className="read-paste-foot">
                <span className="muted">{text.trim().length} / 2000</span>
                <button className="go-btn" type="submit" disabled={busy || !text.trim()}>{busy ? "Opening…" : "Read this"}</button>
              </div>
            </form>
          </details>
        </>
      ) : null}
    </section>
  );
}
