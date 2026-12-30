import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import TestView from "./TestView.jsx";
import Gate from "./Gate.jsx";
import CourseSession from "./CourseSession.jsx";
import { LevelIndex, LevelPage } from "./LevelPages.jsx";
import Home, { Notebook } from "./Home.jsx";
import ReadIndex from "./ReadIndex.jsx";
import ReadLevel from "./ReadLevel.jsx";
import ReadStory from "./ReadStory.jsx";
import Reader from "./Reader.jsx";
import KanjiWeb from "./KanjiWeb.jsx";
import ReadFeed from "./ReadFeed.jsx";
import SearchBox from "./SearchBox.jsx";
import { InspectDrawer } from "./InspectCard.jsx";
import { SoundToggle } from "./sound.jsx";
import { ThemeToggle } from "./theme.jsx";

// /level/N/continue: jump to whatever that level needs most, else its page.
function ContinueRoute({ level, go }) {
  useEffect(() => {
    api.courseLevel(level)
      .then((data) => go(data.course.next_mode ? `/level/${level}/${data.course.next_mode}` : `/level/${level}`))
      .catch(() => go(`/level/${level}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);
  return <p className="muted panel">Finding your next step…</p>;
}

const FOCUS_KEY = "kani-practice-v1";

function viewFromPath(pathname) {
  if (pathname.startsWith("/session") || pathname.startsWith("/drill")) return "session";
  if (pathname.startsWith("/levels")) return "levels";
  if (pathname.startsWith("/today")) return "today";
  if (pathname.startsWith("/gate")) return "gate";
  if (pathname.startsWith("/read/today")) return "read-today";
  if (pathname.startsWith("/read/feed")) return "read-feed";
  if (pathname.startsWith("/read/story/")) return "read-story";
  if (pathname.startsWith("/read/level/")) return "read-level";
  if (pathname.startsWith("/read/p/")) return "read-passage";
  if (pathname === "/read" || pathname.startsWith("/read/")) return "read";
  if (/^\/level\/\d+\/web\/?$/.test(pathname)) return "web";
  const match = pathname.match(/^\/level\/(\d+)(?:\/(check|relearn|reviews|ahead|continue))?/);
  if (match) return match[2] ? (match[2] === "continue" ? "continue" : "course") : "level";
  return "dojo";
}

function readLevelFromPath(pathname) {
  const match = pathname.match(/^\/read\/level\/(\d+)/);
  return match ? Math.max(1, Math.min(60, Number(match[1]))) : 1;
}

function storyBandFromPath(pathname) {
  const match = pathname.match(/^\/read\/story\/(\d+)/);
  return match ? Math.max(1, Math.min(60, Number(match[1]))) : 1;
}

function passageIdFromPath(pathname) {
  if (!pathname.startsWith("/read/p/")) return "";
  try {
    return decodeURIComponent(pathname.slice("/read/p/".length));
  } catch {
    return pathname.slice("/read/p/".length);
  }
}

function webLevelFromPath(pathname) {
  const match = pathname.match(/^\/level\/(\d+)\/web/);
  return match ? Math.max(1, Math.min(60, Number(match[1]))) : 1;
}

function levelFromPath(pathname) {
  const match = pathname.match(/^\/level\/(\d+)/);
  return match ? Math.max(1, Math.min(60, Number(match[1]))) : 1;
}

function wantsCustomize(pathname) {
  return ["/practice", "/kanji", "/vocab", "/ghosts", "/leeches", "/warmup", "/glossary"].some((prefix) => pathname.startsWith(prefix));
}

const CONTENT = [["mixed", "Everything"], ["kanji", "Kanji"], ["vocabulary", "Words"], ["radical", "Radicals"]];

function savedRound() {
  try {
    return JSON.parse(localStorage.getItem(FOCUS_KEY));
  } catch {
    return null;
  }
}

function clampLevel(value) {
  return Math.max(1, Math.min(60, Number(value) || 1));
}

function Practice({ navigate, onClose }) {
  const [round, setRound] = useState(() => ({ min: 1, max: 1, type: "mixed", count: 10, ...savedRound() }));

  // Until a round has been picked by hand, offer the levels in the course.
  useEffect(() => {
    if (savedRound()) return;
    api.levels().then(({ levels }) => {
      const started = levels.filter((level) => level.started).map((level) => level.level);
      if (started.length) setRound((prev) => ({ ...prev, min: Math.min(...started), max: Math.max(...started) }));
    }).catch(() => {});
  }, []);

  const update = (key, value) => setRound((prev) => ({ ...prev, [key]: value }));

  function start() {
    const min = clampLevel(round.min);
    const next = { ...round, min, max: Math.max(min, clampLevel(round.max)) };
    localStorage.setItem(FOCUS_KEY, JSON.stringify(next));
    const types = next.type === "mixed" ? "radical,kanji,vocabulary" : next.type;
    onClose();
    navigate("session", { min: next.min, max: next.max, count: next.count, types, pool: "decay", go: 1 });
  }

  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="drawer practice" role="dialog" aria-modal="true" aria-label="Practice" onClick={(event) => event.stopPropagation()}>
        <div className="drawer-head">
          <h2>Practice</h2>
          <button className="drawer-close" onClick={onClose}>Close</button>
        </div>
        <p className="muted">Extra rounds. They don't move your course or today's set.</p>
        <div className="level-fields">
          <label><span>From level</span><input type="number" inputMode="numeric" min="1" max="60" value={round.min} onChange={(event) => update("min", event.target.value)} /></label>
          <label><span>To level</span><input type="number" inputMode="numeric" min="1" max="60" value={round.max} onChange={(event) => update("max", event.target.value)} /></label>
        </div>
        <div className="segmented" role="group" aria-label="What to practise">
          {CONTENT.map(([id, label]) => (
            <button key={id} aria-pressed={round.type === id} className={round.type === id ? "active" : ""} onClick={() => update("type", id)}>{label}</button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Questions">
          {[5, 10, 20, 40].map((value) => (
            <button key={value} aria-pressed={Number(round.count) === value} className={Number(round.count) === value ? "active" : ""} onClick={() => update("count", value)}>{value}</button>
          ))}
        </div>
        <button className="go-btn wide" onClick={start}>Start {round.count} questions</button>
        <Notebook go={(...args) => { onClose(); navigate(...args); }} />
      </aside>
    </div>
  );
}

const NO_SNAPSHOT = {}; // links into a round always name their levels

const TABS = [
  ["/", "今", "Today", ["dojo", "today", "gate"]],
  ["/levels", "段", "Levels", ["levels", "level", "course", "continue", "web"]],
  ["/read", "読", "Read", ["read", "read-feed", "read-level", "read-story", "read-passage", "read-today"]],
];

function Tabs({ view, navigate }) {
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map(([path, glyph, label, views]) => (
        <button key={path} aria-current={views.includes(view) ? "page" : undefined} onClick={() => navigate(path)}>
          <span lang="ja" aria-hidden="true">{glyph}</span>{label}
        </button>
      ))}
    </nav>
  );
}

function Menu({ onPractice }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const esc = (event) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button className="pill-btn" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button>
      {open ? (
        <div className="menu-list">
          <button className="menu-row" onClick={() => { setOpen(false); onPractice(); }}><span>Practice</span><kbd className="wide-only">⌘K</kbd></button>
          <div className="menu-row"><span>Theme</span><ThemeToggle /></div>
          <div className="menu-row"><span>Sound</span><SoundToggle short /></div>
        </div>
      ) : null}
    </div>
  );
}

export default function App() {
  const [view, setView] = useState(() => viewFromPath(window.location.pathname));
  const [pathname, setPathname] = useState(window.location.pathname);
  const [focus, setFocus] = useState(false);
  const [customize, setCustomize] = useState(() => wantsCustomize(window.location.pathname));
  const [lookup, setLookup] = useState(null);

  useEffect(() => {
    const handler = () => {
      setView(viewFromPath(window.location.pathname));
      setPathname(window.location.pathname);
    };
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);
  useEffect(() => {
    function onKey(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCustomize((open) => !open);
      } else if (event.key === "Escape") {
        setCustomize(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // navigate("session", params) | navigate("dojo") | navigate("/level/3") — paths may carry a query.
  function navigate(next, params = null) {
    const path = next.startsWith("/") ? next : next === "session" ? "/session" : "/";
    const query = params ? `?${new URLSearchParams(params)}` : "";
    window.history.pushState({}, "", `${path}${query}`);
    setView(viewFromPath(path));
    setPathname(window.location.pathname);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className={`app-shell ${focus ? "is-focus" : ""}`}>
      {focus !== "drill" ? (
        <header className="topbar">
          <button className="brand-mark" onClick={() => navigate("dojo")}><span className="seal" lang="ja">先</span><strong>Kani Sensei</strong></button>
          {!focus ? (
            <>
              <Tabs view={view} navigate={navigate} />
              <div className="topbar-meta">
                <SearchBox onOpen={setLookup} />
                <Menu onPractice={() => setCustomize(true)} />
              </div>
            </>
          ) : null}
        </header>
      ) : null}
      {view === "dojo" ? <Home go={navigate} /> : null}
      {view === "session" ? <TestView key={window.location.search} data={NO_SNAPSHOT} title="Practice" onHome={() => navigate("dojo")} onRead={() => navigate("/read/today")} onFocus={setFocus} /> : null}
      {view === "levels" ? <LevelIndex go={navigate} /> : null}
      {view === "level" ? <LevelPage key={pathname} level={levelFromPath(pathname)} go={navigate} /> : null}
      {view === "course" ? (
        <CourseSession key={pathname} level={levelFromPath(pathname)} mode={pathname.split("/")[3]} go={navigate} onFocus={setFocus} />
      ) : null}
      {view === "gate" ? <Gate go={navigate} /> : null}
      {view === "today" ? <CourseSession key={pathname} daily go={navigate} onFocus={setFocus} /> : null}
      {view === "continue" ? <ContinueRoute key={pathname} level={levelFromPath(pathname)} go={navigate} /> : null}
      {view === "read" ? <ReadIndex go={navigate} /> : null}
      {view === "read-feed" ? <ReadFeed go={navigate} /> : null}
      {view === "read-level" ? <ReadLevel key={pathname} level={readLevelFromPath(pathname)} go={navigate} /> : null}
      {view === "read-story" ? <ReadStory key={pathname} band={storyBandFromPath(pathname)} go={navigate} /> : null}
      {view === "web" ? <KanjiWeb key={pathname} level={webLevelFromPath(pathname)} go={navigate} /> : null}
      {view === "read-passage" || view === "read-today" ? (
        <Reader key={pathname} daily={view === "read-today"} passageId={passageIdFromPath(pathname)} go={navigate} />
      ) : null}
      {customize && !focus ? <Practice navigate={navigate} onClose={() => setCustomize(false)} /> : null}
      {lookup ? <InspectDrawer subjectId={lookup} onClose={() => setLookup(null)} /> : null}
    </div>
  );
}
