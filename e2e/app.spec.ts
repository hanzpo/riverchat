import { test, expect, type Page } from '@playwright/test';

const requestedModels: string[] = [];

async function mockStream(page: Page) {
  let count = 0;
  await page.route(/streamChat|run\.app/, async (route) => {
    const body = route.request().postData() || '';
    if (route.request().method() !== 'POST' || !body.includes('messages')) return route.continue();
    count++;
    try {
      requestedModels.push(JSON.parse(body).model);
    } catch {
      requestedModels.push('');
    }
    const reply = `Reply ${count} with **bold** words and a long sentence to select from.`;
    const chunks = reply
      .match(/.{1,8}/gs)!
      .map((t) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`);
    chunks.push('data: [DONE]\n\n');
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' },
      body: chunks.join(''),
    });
  });
}

async function start(page: Page, { skipOnboarding = true } = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('PostHog')) errors.push(m.text());
  });
  await mockStream(page);
  await page.goto('/');
  if (skipOnboarding) {
    await page.getByRole('button', { name: /^Skip/ }).click();
    await expect(page.getByPlaceholder('Ask anything')).toHaveCount(0);
  }
  await page.waitForSelector('[data-booted]', { timeout: 20000 });
  return errors;
}

const nodes = (page: Page) => page.locator('.river-node');
const composer = (page: Page) => page.locator('textarea[data-chat-input]');

async function send(page: Page, text: string, expectedNodes: number) {
  await composer(page).fill(text);
  await composer(page).press('Enter');
  await expect(nodes(page)).toHaveCount(expectedNodes);
  await expect(page.locator('.river-node .spinner')).toHaveCount(0);
}

async function fit(page: Page) {
  await page.locator('.react-flow__controls-fitview').click();
  await page.waitForTimeout(300);
}

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90000 });

test('first visit opens straight into onboarding', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByPlaceholder('Ask anything')).toBeVisible({ timeout: 3000 });
  await expect(page.locator('.app-header')).toBeVisible();
  await page.waitForSelector('[data-booted]', { timeout: 20000 });
  await page.reload();
  await page.waitForSelector('[data-booted]', { timeout: 20000 });
  await expect(page.getByPlaceholder('Ask anything')).toHaveCount(0);
  await expect(composer(page)).toBeVisible();
});

test('loads the app shell without errors', async ({ page }) => {
  const errors = await start(page);
  await expect(page.locator('.app-header')).toContainText('RiverChat');
  await expect(page.locator('.river-switch')).toContainText('Rivers');
  await expect(page.locator('.chat-title')).toHaveText('New thread');
  await expect(page.getByRole('button', { name: 'Keyboard shortcuts' })).toBeVisible();
  await expect(page.locator('.react-flow__controls')).toBeVisible();
  await expect(page.locator('.react-flow__minimap')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('onboarding sends the first message', async ({ page }) => {
  await start(page, { skipOnboarding: false });
  const first = page.getByPlaceholder('Ask anything');
  await expect(first).toBeVisible();
  await first.fill('Hi from onboarding');
  await first.press('Enter');
  await expect(nodes(page)).toHaveCount(2);
  await expect(first).toHaveCount(0);
  await expect(page.locator('.river-name')).toHaveText('Hi from onboarding');
});

test('chat: send, branch from selection, edit, regenerate and delete', async ({ page }) => {
  const errors = await start(page);
  await send(page, 'First question', 2);
  await expect(page.locator('.msg-ai .markdown-content').first()).toContainText('Reply 1');
  await expect(composer(page)).toHaveValue('');
  await send(page, 'Follow up', 4);
  await expect(page.locator('.msg')).toHaveCount(4);

  const paragraph = page.locator('.msg-ai .markdown-content p').first();
  const box = (await paragraph.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 8, { steps: 5 });
  await page.mouse.up();
  await page.locator('.text-highlight-popover .popover-button').click();
  await expect(page.locator('.composer-context')).toBeVisible();
  await expect(composer(page)).toHaveAttribute('placeholder', 'Ask about the selected text');
  await send(page, 'Explain that', 6);
  await expect(page.locator('.river-node .node-quote')).toHaveCount(1);

  await fit(page);
  await nodes(page).filter({ hasText: /First question/ }).first().click({ button: 'right' });
  await page.getByText('Edit and resend').click();
  await page.getByRole('dialog').getByRole('textbox').fill('First question, edited');
  await page.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(nodes(page)).toHaveCount(8);
  await expect(page.locator('.river-node .node-text', { hasText: /^First question$/ })).toHaveCount(1);

  await fit(page);
  await page.locator('.river-node:not(.is-user)').first().click({ button: 'right' });
  await page.locator('.context-menu').getByText('Regenerate').click();
  await expect(nodes(page)).toHaveCount(9);

  await fit(page);
  await page.locator('.river-node.is-user').last().click({ button: 'right' });
  await page.locator('.context-menu').getByText('Delete branch').click();
  await expect(page.getByText('Delete this branch?')).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(nodes(page)).toHaveCount(7);
  expect(errors).toEqual([]);
});

test('threads, full screen and shortcuts', async ({ page }) => {
  await start(page);
  await send(page, 'One', 2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.chat-title')).toHaveCount(0);

  await page.getByRole('button', { name: 'New thread' }).click();
  await expect(page.locator('.chat-title')).toHaveText('New thread');
  await send(page, 'Second root', 4);
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);

  await page.getByTitle('Open full screen').click();
  await expect(page.getByText('Back to graph')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Back to graph')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await page.mouse.click(300, 700);
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Rivers' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Rivers' })).toHaveCount(0);

  await page.keyboard.press('Control+m');
  await expect(page.locator('.react-flow__minimap')).toHaveCount(0);
  await page.keyboard.press('Control+m');
  await expect(page.locator('.react-flow__minimap')).toBeVisible();

  await page.keyboard.press('Control+a');
  await expect(page.locator('.river-node.is-selected')).toHaveCount(4);
});

test('graph: right-drag selects nodes and Delete asks first', async ({ page }) => {
  await start(page);
  await send(page, 'One', 2);
  await send(page, 'Two', 4);
  await page.keyboard.press('Escape');

  const pane = (await page.locator('.react-flow__pane').boundingBox())!;
  await page.mouse.move(pane.x + 20, pane.y + 80);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(pane.x + pane.width - 20, pane.y + pane.height - 20, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.river-node.is-selected')).toHaveCount(4);
  await expect(page.locator('.context-menu')).toHaveCount(0);

  await page.keyboard.press('Delete');
  await expect(page.getByText('Delete 4 messages?')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(nodes(page)).toHaveCount(4);
});

test('models: compare, remove, switch and locked models', async ({ page }) => {
  await start(page);
  await page.getByTitle('Compare with another model').click();
  const chips = page.locator('.composer-model');
  await expect(chips).toHaveCount(2);
  await send(page, 'Two models please', 3);
  expect(new Set(requestedModels.slice(-2)).size).toBe(2);

  await chips.nth(1).hover();
  await page.getByTitle('Remove model').nth(1).click();
  await expect(chips).toHaveCount(1);

  await chips.first().locator('button').first().click();
  const items = page.getByRole('menu').getByRole('menuitem');
  await items.nth(1).click();
  await send(page, 'Switched model', 5);
  expect(requestedModels.at(-1)).not.toBe(requestedModels.at(-3));

  await chips.first().locator('button').first().click();
  await page.getByRole('menu').getByRole('menuitem').last().click();
  await expect(page.getByText(/Upgrade to (Pro|Max)/)).toBeVisible();
  await page.mouse.click(5, 450);
  await expect(page.getByText(/Upgrade to (Pro|Max)/)).toHaveCount(0);

  await page.locator('.composer .icon-btn[title^="Web search"]').click();
  await expect(page.getByRole('dialog', { name: 'Web search' })).toBeVisible();
});

test('rivers: create, open, rename and delete', async ({ page }) => {
  await start(page);
  await send(page, 'Keep me', 2);

  await page.locator('.river-switch').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('New river name').fill('Second river');
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.river-name')).toHaveText('Second river');
  await expect(nodes(page)).toHaveCount(0);

  await page.locator('.river-switch').click();
  await dialog.getByText('Keep me').click();
  await expect(page.locator('.river-name')).toHaveText('Keep me');
  await expect(nodes(page)).toHaveCount(2);

  await page.locator('.river-switch').click();
  const row = (name: string) => dialog.locator('.rd-row', { hasText: name });
  await row('Second river').hover();
  await row('Second river').getByRole('button', { name: 'Rename' }).click();
  const input = dialog.getByRole('textbox').last();
  await input.fill('Renamed river');
  await input.press('Enter');
  await expect(row('Renamed river')).toHaveCount(1);
  await expect(row('Keep me')).toHaveCount(1);

  await row('Renamed river').hover();
  await row('Renamed river').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await expect(row('Renamed river')).toHaveCount(0);
  await expect(row('Keep me')).toHaveCount(1);
});

test('settings and help dialogs', async ({ page }) => {
  await start(page);
  await page.getByTitle(/^Settings/).click();
  await expect(page.getByText('Plan and usage').first()).toBeVisible();
  await expect(page.getByText('$20', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: /^Models$/ }).click();
  await page.getByRole('button', { name: /^Account$/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Plan and usage')).toHaveCount(0);

  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await expect(page.getByRole('dialog')).toContainText('Keyboard shortcuts');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.locator('.auth-btn').click();
  await expect(page.getByText('Continue with Google')).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByText('Continue with Google')).toHaveCount(0);
});

test('river and node positions survive a reload', async ({ page }) => {
  await start(page);
  await send(page, 'Drag me', 2);
  const box = (await page.locator('.river-node.is-user').boundingBox())!;
  await page.mouse.move(box.x + 150, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 350, box.y + 60, { steps: 10 });
  await page.mouse.up();
  const userNode = page.locator('.react-flow__node:has(.river-node.is-user)');
  const moved = await userNode.getAttribute('style');
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForSelector('[data-booted]', { timeout: 20000 });
  await expect(nodes(page)).toHaveCount(2);
  const transform = (style: string | null) => style?.match(/transform:[^;]+/)?.[0];
  expect(transform(moved)).not.toBe('transform: translate(0px, 0px)');
  expect(transform(await userNode.getAttribute('style'))).toBe(transform(moved));
});
