import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import ErrorBoundary from './ui/ErrorBoundary';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={() => (
      <div style={{ maxWidth: 420, margin: '15vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', textAlign: 'center' }}>
        <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
        <p style={{ color: '#5d6776' }}>BriefReady could not finish loading. This is usually a dropped connection.</p>
        <button onClick={() => location.reload()} style={{ height: 36, padding: '0 16px', borderRadius: 10, border: '1px solid #4b5260', background: '#232529', color: '#fff', fontSize: 14 }}>Reload</button>
      </div>
    )}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
