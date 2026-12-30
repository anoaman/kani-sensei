import { useEffect, useState } from "react";
import { api } from "./api.js";

export default function TodayRead({ go }) {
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
