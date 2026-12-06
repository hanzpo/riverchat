import { GitBranch } from '@phosphor-icons/react';
import './TextHighlightPopover.css';

interface TextHighlightPopoverProps {
  position: { x: number; y: number };
  onBranch: () => void;
}

export default function TextHighlightPopover({ position, onBranch }: TextHighlightPopoverProps) {
  return (
    <div className="text-highlight-popover z-[600]" style={{ left: position.x, top: position.y }}>
      <button
        type="button"
        className="popover-button"
        title="Start a new branch with this text as context"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onBranch}
      >
        <GitBranch size={14} />
        Branch from selection
      </button>
    </div>
  );
}
