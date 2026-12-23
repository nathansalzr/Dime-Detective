import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { followMotion } from './lib/motion.js';
import { applyTheme, loadTheme } from './lib/themes.js';
import './index.css';
import './styles/themes.css';
import './styles/case-studio.css';
import './styles/depth.css';
import './styles/header.css';

// Apply the saved theme before the first render so the page never flashes the default colors.
applyTheme(loadTheme());
followMotion();

// BrowserRouter lives here (not in App) so tests can render <App /> inside a MemoryRouter.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
