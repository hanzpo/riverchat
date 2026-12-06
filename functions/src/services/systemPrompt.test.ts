import { describe, expect, it } from 'vitest';
import { systemPrompt } from './systemPrompt.js';

describe('systemPrompt', () => {
  it('names the model, its maker, the app and the date', () => {
    const prompt = systemPrompt(
      { displayName: 'DeepSeek V4.1 Flash', provider: 'DeepSeek' },
      new Date('2026-12-06T12:00:00Z')
    );
    expect(prompt).toContain('You are DeepSeek V4.1 Flash, a model made by DeepSeek.');
    expect(prompt).toContain('RiverChat');
    expect(prompt).toContain('Today is 2026-12-06.');
  });
});
