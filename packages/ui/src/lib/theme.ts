import { useSyncExternalStore } from 'react';

/** What the person asked for. `system` follows the operating system. */
export type Mode = 'light' | 'dark' | 'system';

export interface Theme {
  id: string;
  name: string;
  /** The scheme this theme belongs to: it is only offered, and only shown, in that one. */
  mode: 'light' | 'dark';
  /** Which set of colors in the stylesheets it uses. */
  palette: 'default' | 'pastel';
}

/** The first theme of each mode is that mode's default. */
export const LIGHT_THEMES: readonly Theme[] = [
  { id: 'light', name: 'Light', mode: 'light', palette: 'default' },
  { id: 'light-pastel', name: 'Light Pastel', mode: 'light', palette: 'pastel' },
];

export const DARK_THEMES: readonly Theme[] = [
  { id: 'dark', name: 'Dark', mode: 'dark', palette: 'default' },
  { id: 'dark-pastel', name: 'Dark Pastel', mode: 'dark', palette: 'pastel' },
];

/** A light theme and a dark theme are chosen separately; the mode decides which one shows. */
interface Choice {
  mode: Mode;
  lightTheme: string;
  darkTheme: string;
}

export interface ThemeState extends Choice {
  /** The scheme on screen right now: the chosen mode, or the system's when the mode is `system`. */
  displayedMode: 'light' | 'dark';
  displayedTheme: Theme;
}

const STORAGE_KEY = 'mongo-explorer:theme';
const DEFAULTS: Choice = { mode: 'system', lightTheme: LIGHT_THEMES[0]!.id, darkTheme: DARK_THEMES[0]!.id };

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

const find = (themes: readonly Theme[], id: unknown) => themes.find((theme) => theme.id === id);

function load(): Choice {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Choice>;
    return {
      mode: stored.mode === 'light' || stored.mode === 'dark' || stored.mode === 'system' ? stored.mode : DEFAULTS.mode,
      lightTheme: find(LIGHT_THEMES, stored.lightTheme)?.id ?? DEFAULTS.lightTheme,
      darkTheme: find(DARK_THEMES, stored.darkTheme)?.id ?? DEFAULTS.darkTheme,
    };
  } catch {
    // Storage is unavailable or holds something else; the choice then lasts for this visit only.
    return DEFAULTS;
  }
}

function resolve(choice: Choice): ThemeState {
  const displayedMode = choice.mode === 'system' ? (systemDark.matches ? 'dark' : 'light') : choice.mode;
  const displayedTheme =
    displayedMode === 'light' ? find(LIGHT_THEMES, choice.lightTheme)! : find(DARK_THEMES, choice.darkTheme)!;
  return { ...choice, displayedMode, displayedTheme };
}

/**
 * The stylesheets key off two attributes of <html>. In `system` mode the
 * scheme is left to the browser, so it follows the operating system even
 * before this script runs.
 */
function apply({ mode, displayedTheme }: ThemeState): void {
  const { dataset } = document.documentElement;
  if (mode === 'system') delete dataset.scheme;
  else dataset.scheme = mode;
  if (displayedTheme.palette === 'default') delete dataset.palette;
  else dataset.palette = displayedTheme.palette;
}

let choice = load();
let state = resolve(choice);
// Applied on import, before the first render, so the page never flashes another theme.
apply(state);

const listeners = new Set<() => void>();

function refresh(): void {
  state = resolve(choice);
  apply(state);
  listeners.forEach((listener) => listener());
}

function choose(change: Partial<Choice>): void {
  choice = { ...choice, ...change };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // See load().
  }
  refresh();
}

// When the system switches scheme, the other theme of the pair takes over.
systemDark.addEventListener('change', refresh);

export const setMode = (mode: Mode) => choose({ mode });
export const setLightTheme = (id: string) => choose({ lightTheme: id });
export const setDarkTheme = (id: string) => choose({ darkTheme: id });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useTheme(): ThemeState {
  return useSyncExternalStore(subscribe, () => state);
}
