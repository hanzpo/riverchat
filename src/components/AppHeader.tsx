import { CaretDown, Keyboard, GearSix } from '@phosphor-icons/react';
import './AppHeader.css';

interface Props {
  riverName: string | null;
  showSignIn: boolean;
  onShowRivers: () => void;
  onShowShortcuts: () => void;
  onShowSettings: () => void;
  onSignIn: () => void;
}

export default function AppHeader(props: Props) {
  return (
    <header className="app-header fixed top-3 left-3 z-50">
      <span className="app-name">RiverChat</span>
      <span className="app-divider" />
      <button className="river-switch" title="Rivers (Ctrl+K)" onClick={props.onShowRivers}>
        <span className="river-name">{props.riverName ?? 'Rivers'}</span>
        <CaretDown size={12} />
      </button>
      <span className="app-divider" />
      <button className="icon-btn" title="Keyboard shortcuts" aria-label="Keyboard shortcuts" onClick={props.onShowShortcuts}>
        <Keyboard size={16} />
      </button>
      <button className="icon-btn" title="Settings (Ctrl+,)" aria-label="Settings" onClick={props.onShowSettings}>
        <GearSix size={16} />
      </button>
      {props.showSignIn && (
        <button className="btn-primary auth-btn" onClick={props.onSignIn}>
          Sign in
        </button>
      )}
    </header>
  );
}
