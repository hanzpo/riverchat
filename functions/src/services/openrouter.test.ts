import { describe, expect, it } from 'vitest';
import { estimateTokenCount } from './openrouter.js';

describe('estimateTokenCount', () => {
  it('counts about 4 ASCII characters per token', () => {
    expect(estimateTokenCount('')).toBe(0);
    expect(estimateTokenCount('abcd')).toBe(1);
    expect(estimateTokenCount('abcde')).toBe(2);
  });

  it('counts each non-ASCII character as one token', () => {
    expect(estimateTokenCount('你好世界')).toBe(4);
    expect(estimateTokenCount('ab你')).toBe(2);
  });
});
