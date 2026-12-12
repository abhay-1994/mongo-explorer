import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { FONTS, setFont, useFont } from '../lib/font';
import {
  DARK_THEMES,
  LIGHT_THEMES,
  type Mode,
  setDarkTheme,
  setLightTheme,
  setMode,
  type Theme,
  useTheme,
} from '../lib/theme';
import { Icon, type IconName } from './Icon';

const MODES: ReadonlyArray<{ mode: Mode; icon: IconName; title: string }> = [
  { mode: 'light', icon: 'sun', title: 'Light' },
  { mode: 'dark', icon: 'moon', title: 'Dark' },
  { mode: 'system', icon: 'monitor', title: 'System' },
];

/** The parts of the menu the arrow keys move between, from top to bottom. */
type Section = 'mode' | 'light' | 'dark' | 'font';

interface Focus {
  section: Section;
  index: number;
}

/**
 * Settings, at the foot of the sidebar: one menu holding the theme and the
 * font. The theme part is modeled on the theme menu in Bruno's status bar:
 * pick an appearance (light, dark or system), then a theme for it. Light and
 * dark each keep their own theme, and in system mode both lists are shown
 * side by side. Choosing does not close the menu, so options can be tried one
 * after another.
 */
export function SettingsMenu() {
  const { mode, displayedMode, lightTheme, darkTheme } = useTheme();
  const font = useFont();
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<Focus>({ section: 'mode', index: 0 });

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Record<Section, Array<HTMLElement | null>>>({ mode: [], light: [], dark: [], font: [] });

  const isSystem = mode === 'system';
  const themeLists: Array<'light' | 'dark'> = isSystem ? ['light', 'dark'] : [mode];
  const themesOf = (section: 'light' | 'dark') => (section === 'light' ? LIGHT_THEMES : DARK_THEMES);
  const selectedThemeIn = (section: 'light' | 'dark') => (section === 'light' ? lightTheme : darkTheme);
  const modeIndex = MODES.findIndex((entry) => entry.mode === mode);
  const fontIndex = FONTS.indexOf(font);

  const lengthOf = (section: Section) =>
    section === 'mode' ? MODES.length : section === 'font' ? FONTS.length : themesOf(section).length;

  const openMenu = () => {
    setFocus({ section: 'mode', index: modeIndex });
    setOpen(true);
  };
  const closeMenu = (returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  // Keep keyboard focus on the item the arrow keys point at.
  useEffect(() => {
    if (open) itemRefs.current[focus.section][focus.index]?.focus();
  }, [open, focus]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    const { section, index } = focus;
    const lastIndex = lengthOf(section) - 1;

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        closeMenu(true);
        break;
      case 'Tab':
        closeMenu();
        break;
      case 'ArrowDown':
        event.preventDefault();
        if (section === 'mode') {
          const first = themeLists[0]!;
          const selected = themesOf(first).findIndex((theme) => theme.id === selectedThemeIn(first));
          setFocus({ section: first, index: Math.max(selected, 0) });
        } else if (index < lastIndex) {
          setFocus({ section, index: index + 1 });
        } else if (section !== 'font') {
          setFocus({ section: 'font', index: Math.max(fontIndex, 0) });
        }
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (section === 'mode') break;
        if (index > 0) {
          setFocus({ section, index: index - 1 });
        } else if (section === 'font') {
          const above = themeLists[0]!;
          setFocus({ section: above, index: themesOf(above).length - 1 });
        } else {
          setFocus({ section: 'mode', index: modeIndex });
        }
        break;
      case 'ArrowLeft':
        event.preventDefault();
        if (section === 'mode') {
          if (index > 0) setFocus({ section, index: index - 1 });
        } else if (isSystem && section === 'dark') {
          setFocus({ section: 'light', index: Math.min(index, LIGHT_THEMES.length - 1) });
        }
        break;
      case 'ArrowRight':
        event.preventDefault();
        if (section === 'mode') {
          if (index < lastIndex) setFocus({ section, index: index + 1 });
        } else if (isSystem && section === 'light') {
          setFocus({ section: 'dark', index: Math.min(index, DARK_THEMES.length - 1) });
        }
        break;
    }
  };

  const renderThemeList = (section: 'light' | 'dark', themes: readonly Theme[]) => {
    const label = section === 'light' ? 'Light theme' : 'Dark theme';
    const select = section === 'light' ? setLightTheme : setDarkTheme;
    return (
      <div key={section} className="settings-list">
        <div className="settings-label">
          {label}
          {/* In system mode both lists are shown; mark the one on screen. */}
          {isSystem && displayedMode === section && <span className="settings-badge">Active</span>}
        </div>
        <div role="listbox" aria-label={label}>
          {themes.map((theme, index) => {
            const isSelected = theme.id === selectedThemeIn(section);
            return (
              <button
                key={theme.id}
                ref={(element) => {
                  itemRefs.current[section][index] = element;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                className={`settings-item${isSelected ? ' is-active' : ''}`}
                onClick={() => {
                  setFocus({ section, index });
                  select(theme.id);
                }}
              >
                {theme.name}
                {isSelected && <Icon name="check" />}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="settings" ref={rootRef} onKeyDown={onKeyDown}>
      {open && (
        <div className={`settings-menu${isSystem ? ' two-columns' : ''}`} role="dialog" aria-label="Settings">
          <section className="settings-section">
            <div className="settings-label" id="settings-appearance-label">
              Appearance
            </div>
            <div className="settings-modes" role="radiogroup" aria-labelledby="settings-appearance-label">
              {MODES.map((entry, index) => (
                <button
                  key={entry.mode}
                  ref={(element) => {
                    itemRefs.current.mode[index] = element;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={entry.mode === mode}
                  aria-label={entry.title}
                  title={entry.title}
                  tabIndex={-1}
                  className={`settings-mode${entry.mode === mode ? ' is-active' : ''}`}
                  onClick={() => {
                    setFocus({ section: 'mode', index });
                    setMode(entry.mode);
                  }}
                >
                  <Icon name={entry.icon} size={15} />
                </button>
              ))}
            </div>
          </section>

          <section className="settings-section settings-columns">
            {themeLists.map((section) => renderThemeList(section, themesOf(section)))}
          </section>

          <section className="settings-section">
            <div className="settings-label">Font</div>
            <div role="listbox" aria-label="Font">
              {FONTS.map((option, index) => {
                const isSelected = option === font;
                return (
                  <button
                    key={option.id}
                    ref={(element) => {
                      itemRefs.current.font[index] = element;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={-1}
                    className={`settings-item${isSelected ? ' is-active' : ''}`}
                    // Each name is set in its own face, as a preview.
                    style={{ fontFamily: option.family }}
                    onClick={() => {
                      setFocus({ section: 'font', index });
                      setFont(option.id);
                    }}
                  >
                    {option.name}
                    {isSelected && <Icon name="check" />}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      <button
        ref={triggerRef}
        type="button"
        className="settings-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? closeMenu() : openMenu())}
      >
        <Icon name="sliders" />
        <span className="settings-trigger-label">Settings</span>
        <Icon name={open ? 'chevronDown' : 'chevronUp'} size={12} />
      </button>
    </div>
  );
}
