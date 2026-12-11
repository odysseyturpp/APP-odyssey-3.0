import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {notifyGmpQuotaExceeded} from './lib/googleMapsQuota';

// Tier 1 Maps JS quota / auth failure handling (module root before React render)
(window as unknown as {gm_authFailure?: () => void}).gm_authFailure = () => {
  notifyGmpQuotaExceeded();
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    notifyGmpQuotaExceeded();
  }
};

createRoot(document.getElementById('root')!).render(<App />);
