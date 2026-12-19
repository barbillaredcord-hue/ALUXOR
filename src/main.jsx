import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './styles/settings.css';
import './styles/mobile-responsive.css';
import './styles/mobile-summary-fix.css';
import { registerServiceWorker } from './pwa.js';
import App from './app/App.jsx';

void registerServiceWorker();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
