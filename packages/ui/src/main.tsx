import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// These set the chosen theme and font on <html> as a side effect, so they come before anything renders.
import './lib/theme';
import './lib/font';
import { App } from './App';
import './fonts.css';
import './styles.css';
import './themes.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
