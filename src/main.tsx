import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthRoutes } from './auth/entry';
import { AuthProvider } from './auth/session';
import './styles.css';
import './interactions.css';
import './functional.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider><AuthRoutes/></AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
