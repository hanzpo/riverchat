import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { MessageNode } from '../types';

marked.setOptions({ breaks: true, gfm: true });

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.nodeName.toLowerCase() === 'a' && node.getAttribute('href')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

export function renderMarkdown(content: string): string {
  return DOMPurify.sanitize(marked.parse(content) as string);
}

export function toPlainText(markdown: string): string {
  return markdown
    .replace(/```[^\n]*\n?/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/^\s*([-*_]\s*){3,}$/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|\W)(\*|_)(\S(?:.*?\S)?)\2(?=\W|$)/g, '$1$3')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMins = Math.floor((now.getTime() - date.getTime()) / 60000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffMins < 60 * 24) return `${Math.floor(diffMins / 60)}h ago`;
  if (diffMins < 60 * 24 * 7) return `${Math.floor(diffMins / (60 * 24))}d ago`;

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function getBranchCount(nodeId: string, allNodes?: Record<string, MessageNode>): number {
  if (!allNodes) return 0;
  return Object.values(allNodes).filter((node) => node.branchMetadata?.sourceNodeId === nodeId)
    .length;
}
