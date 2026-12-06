import { createContext, useContext, useId, useLayoutEffect, useState, type ReactNode } from 'react';
import { useData } from './store';

const DEFAULT_ACCENT = '#23624f';
const colorPattern = /^#[0-9a-f]{6}$/i;

interface Appearance {
  accent: string | null;
  pinned: boolean;
}

interface AppearanceControls extends Appearance {
  setAccent: (color: string | null) => void;
  setPinned: (pinned: boolean) => void;
}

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

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { data, updateProfile } = useData();
  const accent = data.profile.accent;
  useLayoutEffect(() => {
    if (!accent) return;
    const root = document.documentElement;
    const tokens = accentTokens(accent);
    Object.entries(tokens).forEach(([key, value]) => root.style.setProperty(key, value));
    root.dataset.customAccent = 'true';
    return () => {
      Object.keys(tokens).forEach(key => root.style.removeProperty(key));
      delete root.dataset.customAccent;
    };
  }, [accent]);

  return <AppearanceContext.Provider value={{
    accent, pinned: data.profile.sidebarPinned,
    setAccent: color => { if (color === null || colorPattern.test(color)) void updateProfile({ accent: color }); },
    setPinned: pinned => { void updateProfile({ sidebarPinned: pinned }); },
  }}>{children}</AppearanceContext.Provider>;
}

export function accentTokens(color: string | null) {
  if (!color || !colorPattern.test(color)) return {};
  return {
    '--custom-accent': color,
    '--custom-ink': contrast(color, '#000000') >= contrast(color, '#ffffff') ? '#000000' : '#ffffff',
    '--custom-accent-dark': readableAccent(color, '#3a3e45'),
    '--custom-accent-light': readableAccent(color, '#e8ebef'),
  };
}

export function useAppearance() {
  const appearance = useContext(AppearanceContext);
  if (!appearance) throw new Error('AppearanceProvider is required');
  return appearance;
}

export function AccentSetting() {
  const { accent, setAccent } = useAppearance();
  return <AccentInput key={accent || DEFAULT_ACCENT} accent={accent} setAccent={setAccent}/>;
}

export function AccentInput({ accent, setAccent }: { accent: string | null; setAccent: (color: string | null) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(accent || DEFAULT_ACCENT);
  const current = accent || DEFAULT_ACCENT;
  return <div className="accent-setting">
    <label htmlFor={id}>Color de acento</label>
    <div className="accent-setting-controls">
      <input id={id} type="color" value={draft} onChange={event => setDraft(event.target.value)}/>
      <output htmlFor={id}>{draft.toUpperCase()}</output>
      <button type="button" className="button secondary" disabled={draft === current} onClick={() => setAccent(draft)}>Aplicar color</button>
      <button type="button" className="button secondary" disabled={!accent} onClick={() => setAccent(null)}>Restablecer color</button>
    </div>
  </div>;
}
