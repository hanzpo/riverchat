import { describe, it, expect } from 'vitest';
import { toPlainText } from './chat';

describe('toPlainText', () => {
  it('strips common markdown', () => {
    const md =
      "# Title\n\nHere is a **bold** and *soft* word.\n\n- one\n- two\n\n```js\nconsole.log('hi')\n```\n\nSee [docs](https://x.y).";
    expect(toPlainText(md)).toBe(
      "Title\nHere is a bold and soft word.\none\ntwo\nconsole.log('hi')\nSee docs."
    );
  });

  it('keeps underscores inside words', () => {
    expect(toPlainText('use snake_case_names here')).toBe('use snake_case_names here');
  });
});
