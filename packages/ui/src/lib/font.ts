import { useSyncExternalStore } from 'react';

/** What the operating system offers; also the fallback behind the bundled faces. */
const SYSTEM_MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace";

export interface Font {
  id: string;
  name: string;
  /** The CSS `font-family` value. The bundled faces are declared in fonts.css. */
  family: string;
}

/** The first font is the default, and the one styles.css names as `--font`. */
export const FONTS: readonly Font[] = [
  { id: 'jetbrains-mono', name: 'JetBrains Mono', family: `'JetBrains Mono Variable', ${SYSTEM_MONO}` },
  { id: 'fira-code', name: 'Fira Code', family: `'Fira Code Variable', ${SYSTEM_MONO}` },
  { id: 'system-mono', name: 'System Mono', family: SYSTEM_MONO },
];

const STORAGE_KEY = 'mongo-explorer:font';
const DEFAULT_FONT = FONTS[0]!;

function load(): Font {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return FONTS.find((font) => font.id === stored) ?? DEFAULT_FONT;
  } catch {
    // Storage is unavailable; the choice then lasts for this visit only.
    return DEFAULT_FONT;
  }
}

/** Every rule takes its typeface from `--font`, so overriding that one property on <html> is enough. */
function apply(font: Font): void {
  const { style } = document.documentElement;
  if (font === DEFAULT_FONT) style.removeProperty('--font');
  else style.setProperty('--font', font.family);
}

let current = load();
// Applied on import, before the first render, so the page is never drawn in another font first.
apply(current);

const listeners = new Set<() => void>();

export function setFont(id: string): void {
  current = FONTS.find((font) => font.id === id) ?? DEFAULT_FONT;
  apply(current);
  try {
    localStorage.setItem(STORAGE_KEY, current.id);
  } catch {
    // See load().
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useFont(): Font {
  return useSyncExternalStore(subscribe, () => current);
}
