import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, PencilSimple, Trash, X } from '@phosphor-icons/react';
import type { River } from '../types';
import ConfirmationModal from './ConfirmationModal';
import { useModalA11y } from '../hooks/useModalA11y';
import './RiverDashboard.css';

interface RiverDashboardProps {
  isOpen: boolean;
  rivers: River[];
  activeRiverId: string | null;
  isLoading?: boolean;
  onCreate?: (name: string) => void;
  onOpen?: (riverId: string) => void;
  onRename?: (riverId: string, newName: string) => void;
  onDelete?: (riverId: string) => void;
  onClose?: () => void;
}

interface DeleteConfirmation {
  isOpen: boolean;
  riverId: string;
  riverName: string;
}

const CLOSED_CONFIRMATION: DeleteConfirmation = { isOpen: false, riverId: '', riverName: '' };

function formatDate(dateString: string, now: number): string {
  const date = new Date(dateString);
  const diffMs = now - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function getNodeCount(river: River): number {
  if (!river.nodes || typeof river.nodes !== 'object') return 0;
  return Object.keys(river.nodes).length;
}

export default function RiverDashboard(props: RiverDashboardProps) {
  if (!props.isOpen) return null;
  return <RiverDashboardDialog {...props} />;
}

function RiverDashboardDialog({
  rivers,
  activeRiverId,
  isLoading = false,
  onCreate,
  onOpen,
  onRename,
  onDelete,
  onClose,
}: RiverDashboardProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalA11y(true, modalRef);

  const [now] = useState(() => Date.now());
  const [newRiverName, setNewRiverName] = useState('');
  const [editingRiverId, setEditingRiverId] = useState<string | null>(null);
  const [editingRiverName, setEditingRiverName] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] =
    useState<DeleteConfirmation>(CLOSED_CONFIRMATION);
  const editingIdRef = useRef<string | null>(null);
  const editingNameRef = useRef('');
  const renameInputRef = useRef<HTMLInputElement>(null);

  const sortedRivers = useMemo(() => {
    if (!Array.isArray(rivers)) return [];
    return [...rivers].sort(
      (a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()
    );
  }, [rivers]);

  useEffect(() => {
    if (!editingRiverId) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [editingRiverId]);

  function handleCreateRiver() {
    const name = newRiverName.trim();
    if (!name || isLoading) return;
    onCreate?.(name);
    setNewRiverName('');
  }

  function handleOpenRiver(riverId: string) {
    if (editingIdRef.current) return;
    onOpen?.(riverId);
    onClose?.();
  }

  function setRenameName(name: string) {
    editingNameRef.current = name;
    setEditingRiverName(name);
  }

  function handleRenameRiver(river: River) {
    editingIdRef.current = river.id;
    setEditingRiverId(river.id);
    setRenameName(river.name);
  }

  function cancelRename() {
    editingIdRef.current = null;
    setEditingRiverId(null);
    setRenameName('');
  }

  function confirmRename() {
    const riverId = editingIdRef.current;
    if (!riverId) return;
    const trimmed = editingNameRef.current.trim();
    const river = rivers.find((r) => r.id === riverId);
    if (trimmed && river && trimmed !== river.name) {
      onRename?.(riverId, trimmed);
    }
    cancelRename();
  }

  function confirmDelete() {
    if (deleteConfirmation.riverId) {
      onDelete?.(deleteConfirmation.riverId);
    }
    setDeleteConfirmation(CLOSED_CONFIRMATION);
  }

  return (
    <>
      <div
        className="modal-backdrop z-[200]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div
          ref={modalRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="river-dashboard-title"
          className="modal-content w-[560px] max-h-[80vh] p-6 flex flex-col"
        >
          <div className="flex items-center justify-between mb-4">
            <h2 id="river-dashboard-title" className="text-base font-semibold">
              Rivers
            </h2>
            <button
              type="button"
              className="icon-btn -mr-1.5"
              aria-label="Close"
              onClick={() => onClose?.()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex gap-2 mb-4">
            <input
              value={newRiverName}
              type="text"
              placeholder="New river name"
              aria-label="New river name"
              className="input-material flex-1"
              onChange={(e) => setNewRiverName(e.target.value)}
              onKeyUp={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleCreateRiver();
              }}
            />
            <button
              type="button"
              className="btn-primary whitespace-nowrap"
              disabled={!newRiverName.trim() || isLoading}
              onClick={handleCreateRiver}
            >
              Create river
            </button>
          </div>

          <div className="flex-1 overflow-y-auto -mx-2 min-h-0">
            {sortedRivers.map((river) => {
              const nodeCount = getNodeCount(river);
              return (
                <div
                  key={river.id}
                  className="rd-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenRiver(river.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.target === e.currentTarget)
                      handleOpenRiver(river.id);
                  }}
                >
                  {editingRiverId === river.id ? (
                    <div
                      className="flex items-center gap-1 flex-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        ref={renameInputRef}
                        value={editingRiverName}
                        type="text"
                        aria-label="River name"
                        className="input-material flex-1"
                        style={{ padding: '4px 8px' }}
                        onChange={(e) => setRenameName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            e.stopPropagation();
                            confirmRename();
                          } else if (e.key === 'Escape') {
                            e.stopPropagation();
                            cancelRename();
                          }
                        }}
                        onBlur={confirmRename}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Save"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          confirmRename();
                        }}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Cancel"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          cancelRename();
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium truncate">{river.name}</span>
                          {river.id === activeRiverId && (
                            <span className="rd-current-pill">Current</span>
                          )}
                        </div>
                        <div
                          className="text-xs mt-0.5"
                          style={{ color: 'var(--color-text-tertiary)' }}
                        >
                          {formatDate(river.lastModified, now)} · {nodeCount}{' '}
                          {nodeCount === 1 ? 'message' : 'messages'}
                        </div>
                      </div>
                      <div
                        className="rd-row-actions flex gap-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={isLoading}
                          aria-label="Rename"
                          title="Rename"
                          onClick={() => handleRenameRiver(river)}
                        >
                          <PencilSimple size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={isLoading}
                          aria-label="Delete"
                          title="Delete"
                          onClick={() =>
                            setDeleteConfirmation({
                              isOpen: true,
                              riverId: river.id,
                              riverName: river.name,
                            })
                          }
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {isLoading && (
            <div
              className="absolute inset-0 flex items-center justify-center rounded-xl"
              style={{ background: 'rgba(0, 0, 0, 0.5)' }}
              role="status"
              aria-label="Loading"
            >
              <span className="spinner" style={{ width: 20, height: 20 }}></span>
            </div>
          )}
        </div>
      </div>

      <ConfirmationModal
        isOpen={deleteConfirmation.isOpen}
        title={`Delete “${deleteConfirmation.riverName}”?`}
        message="This river and all its messages will be deleted. This can't be undone."
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        onConfirm={confirmDelete}
        onClose={() => setDeleteConfirmation((c) => ({ ...c, isOpen: false }))}
      />
    </>
  );
}
