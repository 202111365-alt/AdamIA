import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthRoutes } from './auth/entry';
import { AuthProvider } from './auth/session';
import { PwaProvider, registerOfflineNotice } from './pwa';
import './styles.css';
import './interactions.css';
import './functional.css';
import './campus.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <PwaProvider><AuthProvider><AuthRoutes/></AuthProvider></PwaProvider>
    </BrowserRouter>
  </StrictMode>,
);

registerOfflineNotice();
