import { useEffect, useState } from "react";

// index.html sets data-theme before the first paint with the same rule.
const THEME_KEY = "kani-theme";
const THEME_EVENT = "kani-theme";
const PAPER = { light: "#f2ede2", dark: "#161410" };
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function themeChoice() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === "dark" || stored === "light" ? stored : null;
  } catch {
    return null;
  }
}

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme = themeChoice() || (systemDark.matches ? "dark" : "light")) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPER[theme]);
  window.dispatchEvent(new Event(THEME_EVENT));
}

applyTheme();
// Follow the phone until a theme is picked by hand.
systemDark.addEventListener?.("change", () => {
  if (!themeChoice()) applyTheme();
});

export function onThemeChange(listener) {
  window.addEventListener(THEME_EVENT, listener);
  return () => window.removeEventListener(THEME_EVENT, listener);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => onThemeChange(() => setTheme(currentTheme())), []);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* private mode */
    }
    applyTheme(next);
  }

  const label = theme === "dark" ? "Dark" : "Light";
  return (
    <button type="button" className="text-btn theme-toggle" aria-label={`Theme: ${label}`} onClick={toggle}>
      {label}
    </button>
  );
}
