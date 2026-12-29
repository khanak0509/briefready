// Entry point. The outer ErrorBoundary is the last line of defence: if the app (or a chunk it needs) throws while
// loading, the visitor gets a Reload button instead of a white page (commit 2badcd8). Its fallback is plain inline
// styles on purpose: it must not depend on Tailwind, the kit, or anything else that could be what just failed.
// The colours are the ink-3 and btn tokens from index.css, copied by hand for that reason.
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
