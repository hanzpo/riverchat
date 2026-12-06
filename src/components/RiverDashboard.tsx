import { useMemo, useState } from 'react';
import { PencilSimple, Trash } from '@phosphor-icons/react';
import type { RiverMetadata } from '../types';
import { formatTime } from '../utils/chat';
import ConfirmationModal from './ConfirmationModal';
import Dialog from './Dialog';
import './RiverDashboard.css';

interface RiverDashboardProps {
  rivers: RiverMetadata[];
  activeRiverId: string | null;
  busy: boolean;
  onCreate: (name: string) => void;
  onOpen: (riverId: string) => void;
  onRename: (riverId: string, newName: string) => void;
  onDelete: (riverId: string) => void;
  onClose: () => void;
}

type RowMode =
  | { kind: 'idle' }
  | { kind: 'renaming'; riverId: string; name: string }
  | { kind: 'deleting'; river: RiverMetadata };

export default function RiverDashboard({
  rivers,
  activeRiverId,
  busy,
  onCreate,
  onOpen,
  onRename,
  onDelete,
  onClose,
}: RiverDashboardProps) {
  const [newRiverName, setNewRiverName] = useState('');
  const [mode, setMode] = useState<RowMode>({ kind: 'idle' });

  const sortedRivers = useMemo(
    () => [...rivers].sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified)),
    [rivers]
  );

  function create() {
    const name = newRiverName.trim();
    if (!name || busy) return;
    onCreate(name);
    setNewRiverName('');
  }

  function finishRename() {
    if (mode.kind !== 'renaming') return;
    const name = mode.name.trim();
    const river = rivers.find((r) => r.id === mode.riverId);
    if (name && river && name !== river.name) onRename(mode.riverId, name);
    setMode({ kind: 'idle' });
  }

  return (
    <>
      <Dialog title="Rivers" width={560} showClose className="max-h-[80vh] p-6 flex flex-col" onClose={onClose}>
        <div className="flex gap-2 mb-4">
          <input
            value={newRiverName}
            type="text"
            placeholder="New river name"
            aria-label="New river name"
            className="input-material flex-1"
            onChange={(e) => setNewRiverName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) create();
            }}
          />
          <button
            type="button"
            className="btn-primary whitespace-nowrap"
            disabled={!newRiverName.trim() || busy}
            onClick={create}
          >
            Create
          </button>
        </div>

        <div className="flex-1 overflow-y-auto -mx-2 min-h-0">
          {sortedRivers.map((river) =>
            mode.kind === 'renaming' && mode.riverId === river.id ? (
              <div key={river.id} className="rd-row">
                <input
                  autoFocus
                  value={mode.name}
                  type="text"
                  aria-label="River name"
                  className="input-material flex-1"
                  style={{ padding: '4px 8px' }}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setMode({ ...mode, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) finishRename();
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setMode({ kind: 'idle' });
                    }
                  }}
                  onBlur={finishRename}
                />
              </div>
            ) : (
              <div
                key={river.id}
                className="rd-row"
                role="button"
                tabIndex={0}
                onClick={() => onOpen(river.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(river.id);
                }}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium truncate">{river.name}</span>
                    {river.id === activeRiverId && <span className="rd-current-pill">Current</span>}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                    {formatTime(Date.parse(river.lastModified))} · {river.nodeCount}{' '}
                    {river.nodeCount === 1 ? 'message' : 'messages'}
                  </div>
                </div>
                <div className="rd-row-actions flex gap-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={busy}
                    aria-label="Rename"
                    title="Rename"
                    onClick={() => setMode({ kind: 'renaming', riverId: river.id, name: river.name })}
                  >
                    <PencilSimple size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={busy}
                    aria-label="Delete"
                    title="Delete"
                    onClick={() => setMode({ kind: 'deleting', river })}
                  >
                    <Trash size={14} />
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </Dialog>

      {mode.kind === 'deleting' && (
        <ConfirmationModal
          title={`Delete “${mode.river.name}”?`}
          message="This river and all its messages will be deleted. You cannot undo this."
          onConfirm={() => onDelete(mode.river.id)}
          onClose={() => setMode({ kind: 'idle' })}
        />
      )}
    </>
  );
}
