import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useData } from './store';

const DEFAULT_ACCENT = '#dcf991';
const colorPattern = /^#[0-9a-f]{6}$/i;

interface Appearance {
  accent: string | null;
  pinned: boolean;
}

interface AppearanceControls extends Appearance {
  setAccent: (color: string | null) => void;
  setPinned: (pinned: boolean) => void;
}

const defaults: Appearance = { accent: null, pinned: false };
const AppearanceContext = createContext<AppearanceControls | null>(null);

function channels(color: string) {
  return [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
}

function luminance(color: string) {
  const [red, green, blue] = channels(color).map(channel => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  return .2126 * red + .7152 * green + .0722 * blue;
}

function contrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function readableAccent(color: string, surface: string) {
  const end = luminance(surface) < .2 ? 255 : 0;
  const start = channels(color);
  for (let factor = 0; factor < 1; factor += .025) {
    const adjusted = '#' + start.map(channel => Math.round(channel + (end - channel) * factor).toString(16).padStart(2, '0')).join('');
    if (contrast(adjusted, surface) >= 5.5) return adjusted;
  }
  return end === 255 ? '#ffffff' : '#000000';
}

function loadPreference(key: string): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null') as Partial<Appearance> | null;
    return {
      accent: typeof saved?.accent === 'string' && colorPattern.test(saved.accent) ? saved.accent : null,
      pinned: saved?.pinned === true,
    };
  } catch {
    return defaults;
  }
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { data } = useData();
  const identity = data.profile.email.trim().toLowerCase() || data.profile.name.trim().toLowerCase();
  const storageKey = `adam-ia-appearance-v1:${identity}`;
  const [saved, setSaved] = useState(() => ({ key: storageKey, value: loadPreference(storageKey) }));
  const preference = saved.key === storageKey ? saved.value : loadPreference(storageKey);

  const update = (patch: Partial<Appearance>) => {
    const next = { ...preference, ...patch };
    setSaved({ key: storageKey, value: next });
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The current session can still use the preference.
    }
  };

  useLayoutEffect(() => {
    if (!preference.accent) return;
    const root = document.documentElement;
    const color = preference.accent;
    const tokens = {
      '--student-accent': color,
      '--student-ink': contrast(color, '#000000') >= contrast(color, '#ffffff') ? '#000000' : '#ffffff',
      '--student-accent-dark': readableAccent(color, '#242627'),
      '--student-accent-light': readableAccent(color, '#e8efda'),
    };
    Object.entries(tokens).forEach(([key, value]) => root.style.setProperty(key, value));
    root.dataset.customAccent = 'true';
    return () => {
      Object.keys(tokens).forEach(key => root.style.removeProperty(key));
      delete root.dataset.customAccent;
    };
  }, [preference.accent]);

  return <AppearanceContext.Provider value={{
    ...preference,
    setAccent: color => { if (color === null || colorPattern.test(color)) update({ accent: color }); },
    setPinned: pinned => update({ pinned }),
  }}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  const appearance = useContext(AppearanceContext);
  if (!appearance) throw new Error('AppearanceProvider is required');
  return appearance;
}

export function AccentSetting() {
  const { accent, setAccent } = useAppearance();
  return <div className="accent-setting">
    <label htmlFor="student-accent">Color de acento</label>
    <div className="accent-setting-controls">
      <input id="student-accent" type="color" value={accent || DEFAULT_ACCENT} onChange={event => setAccent(event.target.value)}/>
      <output htmlFor="student-accent">{(accent || DEFAULT_ACCENT).toUpperCase()}</output>
      <button type="button" className="button secondary" disabled={!accent} onClick={() => setAccent(null)}>Restablecer color</button>
    </div>
  </div>;
}
