import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallState {
  installed: boolean;
  available: boolean;
  install: () => Promise<void>;
}

const InstallContext = createContext<InstallState | null>(null);

function inAppWindow() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [installed, setInstalled] = useState(inAppWindow);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone)');
    const syncMode = () => { if (inAppWindow()) setInstalled(true); };
    const ready = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const done = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    mode.addEventListener('change', syncMode);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', done);
      mode.removeEventListener('change', syncMode);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    setPrompt(null);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') setInstalled(true);
    } catch {
      // The browser's installation menu remains available.
    }
  }

  return <InstallContext.Provider value={{ installed, available: Boolean(prompt), install }}>{children}</InstallContext.Provider>;
}

export function InstallApp() {
  const state = useContext(InstallContext);
  if (!state) return null;
  if (state.installed) return <p className="muted" role="status">AdamIA ya está instalada en este dispositivo.</p>;
  return <div className="install-app">
    {state.available && <button type="button" className="button" onClick={() => void state.install()}><Download size={17}/> Instalar aplicación</button>}
    <details>
      <summary>Cómo instalar en el celular</summary>
      <ul>
        <li><strong>Android:</strong> en Chrome, abre el menú y elige <strong>Instalar aplicación</strong> o <strong>Añadir a la pantalla de inicio</strong>.</li>
        <li><strong>iPhone o iPad:</strong> en Safari, toca <strong>Compartir → Añadir a la pantalla de inicio</strong>. Si aparece <strong>Abrir como app web</strong>, actívalo antes de añadir.</li>
      </ul>
    </details>
  </div>;
}

export function registerOfflineNotice() {
  if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/service-worker.js').catch(error => {
      console.warn('AdamIA no pudo habilitar el aviso sin conexión.', error);
    });
  }
}
