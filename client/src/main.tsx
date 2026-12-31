import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './styles/emotes.css';
import './styles/grandmaster-ivory.css';
import App from './App';

class AppBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="subpage-loading" role="alert">
        <div>
          <h1>Couldn’t load the game</h1>
          <p>Check your connection and reload to try reconnecting to your room.</p>
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            Reload game
          </button>
        </div>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppBoundary><App /></AppBoundary>
  </StrictMode>,
);
