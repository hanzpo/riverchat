import { CaretDown, Keyboard, GearSix } from '@phosphor-icons/react';
import type { ChatPanelUser } from '../stores/ui';
import './AppHeader.css';

interface Props {
  riverName: string | null;
  currentUser: ChatPanelUser | null;
  isAuthenticating: boolean;
  onShowRivers: () => void;
  onShowHelp: () => void;
  onShowSettings: () => void;
  onShowAuth: () => void;
}

export default function AppHeader(props: Props) {
  const { currentUser, isAuthenticating } = props;
  return (
    <header className="app-header fixed top-3 left-3 z-50">
      <span className="app-name">RiverChat</span>
      <span className="app-divider" />
      <button className="river-switch" title="Rivers (Ctrl+K)" onClick={props.onShowRivers}>
        <span className="river-name">{props.riverName ?? 'Rivers'}</span>
        <CaretDown size={12} />
      </button>
      <span className="app-divider" />
      <button className="icon-btn" title="Keyboard shortcuts" onClick={props.onShowHelp}>
        <Keyboard size={16} />
      </button>
      <button className="icon-btn" title="Settings (Ctrl+,)" onClick={props.onShowSettings}>
        <GearSix size={16} />
      </button>
      {(!currentUser || currentUser.isAnonymous || isAuthenticating) && (
        <button
          className="btn-primary auth-btn"
          disabled={isAuthenticating}
          onClick={props.onShowAuth}
        >
          {isAuthenticating ? 'Signing in' : currentUser?.isAnonymous ? 'Sign up' : 'Sign in'}
        </button>
      )}
    </header>
  );
}
