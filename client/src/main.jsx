import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { applyTheme, loadTheme } from './lib/themes.js';
import './index.css';
import './styles/themes.css';

// Apply the saved theme before the first render so the page never flashes the default colors.
applyTheme(loadTheme());

// BrowserRouter lives here (not in App) so tests can render <App /> inside a MemoryRouter.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
