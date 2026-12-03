import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppearanceProvider } from './appearance';
import App from './App';
import { DataProvider } from './store';
import './styles.css';
import './interactions.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <DataProvider>
        <AppearanceProvider>
          <App/>
        </AppearanceProvider>
      </DataProvider>
    </BrowserRouter>
  </StrictMode>,
);
