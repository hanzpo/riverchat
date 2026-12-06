import { GitBranch } from '@phosphor-icons/react';
import './TextHighlightPopover.css';

interface TextHighlightPopoverProps {
  visible: boolean;
  position: { x: number; y: number };
  onBranch?: () => void;
}

export default function TextHighlightPopover({
  visible,
  position,
  onBranch,
}: TextHighlightPopoverProps) {
  if (!visible) return null;

  return (
    <div
      className="text-highlight-popover z-[600]"
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
    >
      <button
        type="button"
        className="popover-button"
        title="Start a new branch with this text as context"
        onClick={(e) => {
          e.stopPropagation();
          onBranch?.();
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <GitBranch size={14} />
        Branch from selection
      </button>
    </div>
  );
}
