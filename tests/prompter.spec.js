import { test, expect } from '@playwright/test';

const words = (n) => Array.from({ length: n }, (_, i) => `מילה${i}`).join(' ');
const textY = (page) =>
  page.locator('#text').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);

async function open(page, script, { countdown = '0' } = {}) {
  await page.goto('/');
  await page.locator('#script').fill(script);
  await page.locator('[data-setting=countdown]').fill(countdown);
  await page.locator('#start').click();
}

test('shows word count and estimated duration', async ({ page }) => {
  await page.goto('/');
  await page.locator('#script').fill(`[שקף 1] ${words(260)}`);
  await expect(page.locator('#stats')).toContainText('260 מילים');
  await expect(page.locator('#stats')).toContainText('2:00');
});

test('scrolls at the configured words per minute', async ({ page }) => {
  await open(page, words(130)); // 130 words at 130 wpm = 60 seconds
  const height = await page.locator('#text').evaluate((el) => el.offsetHeight);
  const y0 = await textY(page);
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  const y1 = await textY(page);
  const seconds = (Date.now() - t0) / 1000;
  const expected = (height / 60) * seconds;
  expect(Math.abs(y0 - y1 - expected) / expected).toBeLessThan(0.1);
});

test('space pauses and resumes, PageUp goes back', async ({ page }) => {
  await open(page, words(130));
  await page.waitForTimeout(1500);
  await page.keyboard.press('Space');
  const paused = await textY(page);
  await page.waitForTimeout(500);
  expect(await textY(page)).toBe(paused);
  await page.keyboard.press('PageUp');
  expect(await textY(page)).toBeGreaterThan(paused);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(500);
  await expect(page.locator('#prompter-view')).toHaveClass(/playing/);
});

test('countdown runs before scrolling starts', async ({ page }) => {
  await open(page, words(130), { countdown: '2' });
  await expect(page.locator('#countdown')).toBeVisible();
  const y0 = await textY(page);
  await page.waitForTimeout(800);
  expect(await textY(page)).toBe(y0);
  await expect(page.locator('#countdown')).toBeHidden({ timeout: 3000 });
  await expect(page.locator('#prompter-view')).toHaveClass(/playing/);
});

test('Hebrew line that opens with an English term stays right-to-left', async ({ page }) => {
  await open(page, 'ISTQB הוא גוף ההסמכה\nThis line is English only\n[שקף 2] המשך');
  const p = page.locator('#text p');
  await expect(p.nth(0)).toHaveAttribute('dir', 'rtl');
  await expect(p.nth(1)).toHaveAttribute('dir', 'ltr');
  await expect(p.nth(2).locator('.cue')).toHaveText('שקף 2');
});

test('script and settings survive a reload', async ({ page }) => {
  await page.goto('/');
  await page.locator('#script').fill('תסריט לבדיקת שמירה');
  await page.locator('[data-setting=wpm]').fill('150');
  await page.locator('[data-setting=mirrorH]').check();
  await expect(page.locator('#save-state')).toContainText('נשמר');
  await page.reload();
  await expect(page.locator('#script')).toHaveValue('תסריט לבדיקת שמירה');
  await expect(page.locator('[data-setting=wpm]')).toHaveValue('150');
  await page.locator('#start').click();
  await expect(page.locator('#stage')).toHaveClass(/flip-h/);
});

test('Escape returns to the editor', async ({ page }) => {
  await open(page, words(50));
  await page.keyboard.press('Escape');
  await expect(page.locator('#editor-view')).toBeVisible();
  await expect(page.locator('#prompter-view')).toBeHidden();
});

test('no errors and no external requests', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  // The one expected miss: the check for an accounts service, absent on a plain static copy.
  page.on('console', (m) => m.type() === 'error' && !m.location().url.includes('/.netlify/identity/settings')
    && problems.push(m.text()));
  page.on('request', (r) => !r.url().startsWith('http://localhost:8123') && problems.push(r.url()));
  await open(page, words(50));
  await page.waitForTimeout(500);
  expect(problems).toEqual([]);
});

test.describe('English interface', () => {
  test('toggle switches texts, direction and sample, and is remembered', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('#editor-view .lang-btn').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#start')).toHaveText('▶ Start reading');
    await expect(page.locator('#stats')).toContainText('words per minute');
    await expect(page.locator('#script')).toHaveValue(/Hello and welcome/);
    await expect(page.locator('#editor-view .lang-btn')).toHaveText('עברית');
    await page.reload();
    await expect(page.locator('#editor-view h1')).toHaveText('Teleprompter');
  });

  test('switching language never replaces a script the user wrote', async ({ page }) => {
    await page.goto('/');
    await page.locator('#script').fill('התסריט שלי');
    await page.locator('#editor-view .lang-btn').click();
    await expect(page.locator('#script')).toHaveValue('התסריט שלי');
  });

  test('browser in English opens in English, and right arrow moves forward', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'en-US' });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.locator('#editor-view h1')).toHaveText('Teleprompter');
    await page.locator('#script').fill(words(130));
    await page.locator('[data-setting=countdown]').fill('0');
    await page.locator('#start').click();
    await page.keyboard.press('Space');
    const y = await textY(page);
    await page.keyboard.press('ArrowRight');
    expect(await textY(page)).toBeLessThan(y);
    await ctx.close();
  });
});
