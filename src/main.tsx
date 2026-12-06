import './style.css';
import { StrictMode } from 'react';
import { createRoot, type ErrorInfo } from 'react-dom/client';
import App from './app/App';
import { initPostHog, captureException } from './lib/analytics';

try {
  initPostHog();
} catch (error) {
  console.error('Failed to initialize PostHog analytics:', error);
}

function reportRenderError(type: string) {
  return (error: unknown, info: ErrorInfo) => {
    console.error(`[App] ${type}:`, error);
    try {
      captureException(error, { type, componentStack: info.componentStack });
    } catch {
      return;
    }
  };
}

createRoot(document.getElementById('app')!, {
  onUncaughtError: reportRenderError('react_uncaught_error'),
  onCaughtError: reportRenderError('react_caught_error'),
}).render(
  <StrictMode>
    <App />
  </StrictMode>
);
