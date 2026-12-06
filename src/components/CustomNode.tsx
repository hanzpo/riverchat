import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { WarningCircle, ArrowBendDownRight } from '@phosphor-icons/react';
import type { MessageNode } from '../types';
import { toPlainText, formatTime } from '../utils/chat';
import './CustomNode.css';

export type RiverFlowNode = Node<{ message: MessageNode }, 'custom'>;

function CustomNode({ data, selected }: NodeProps<RiverFlowNode>) {
  const node = data.message;
  const preview = toPlainText(node.content.slice(0, 600));
  const className = [
    'river-node',
    node.type === 'user' && 'is-user',
    node.state === 'error' && 'is-error',
    selected && 'is-selected',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className}>
      <Handle type="target" position={Position.Top} className="river-handle" />

      <div className="node-head">
        <span className="node-who">
          {node.branchMetadata && <ArrowBendDownRight size={12} />}
          {node.type === 'user' ? 'You' : (node.model?.name ?? 'Assistant')}
        </span>
        {node.state === 'generating' ? (
          <span className="spinner" aria-label="Generating" />
        ) : node.state === 'error' ? (
          <WarningCircle size={14} className="node-error-icon" aria-label="Failed" />
        ) : (
          <span className="node-time">{formatTime(node.timestamp)}</span>
        )}
      </div>

      {node.branchMetadata && <p className="node-quote">{node.branchMetadata.highlightedText}</p>}

      {preview ? (
        <p className="node-text">{preview}</p>
      ) : node.state === 'generating' ? (
        <p className="node-text node-muted">Thinking</p>
      ) : null}

      {node.state === 'error' && node.error && (
        <p className="node-error" title={node.error}>
          {node.error}
        </p>
      )}

      <Handle type="source" position={Position.Bottom} className="river-handle" />
    </div>
  );
}

export default memo(CustomNode);
