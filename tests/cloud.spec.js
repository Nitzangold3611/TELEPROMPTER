// Accounts, separation between users and sync, against tests/dev-server.js.
import { test, expect } from '@playwright/test';

const URL = 'http://localhost:8124/';
const A = { email: 'a@test.local', password: 'password-a' };
const B = { email: 'b@test.local', password: 'password-b' };
const uid = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

async function signIn(page, who) {
  await page.goto(URL);
  await page.locator('#login-email').fill(who.email);
  await page.locator('#login-password').fill(who.password);
  await page.locator('#login-form button[type=submit]').click();
  await expect(page.locator('#sync-state')).toHaveText('מסונכרן');
}

async function addScript(page, title, text) {
  await page.locator('#new-script').click();
  await page.locator('#title').fill(title);
  await page.locator('#script').fill(text);
  await expect(page.locator('#sync-state')).toHaveText('מסונכרן');
}

// Direct calls to the service, the way an attacker with a valid account would make them.
async function token(request, who) {
  const res = await request.post(`${URL}.netlify/identity/token`, {
    form: { grant_type: 'password', username: who.email, password: who.password },
  });
  return (await res.json()).access_token;
}
const scripts = (request, tok, method = 'GET', data) =>
  request.fetch(`${URL}.netlify/functions/scripts`, { method, data, headers: tok ? { Authorization: `Bearer ${tok}` } : {} });

test('sign-in is required, and a wrong password is refused', async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('#auth-view')).toBeVisible();
  await expect(page.locator('#editor-view')).toBeHidden();
  await page.locator('#login-email').fill(A.email);
  await page.locator('#login-password').fill('wrong');
  await page.locator('#login-form button[type=submit]').click();
  await expect(page.locator('#auth-msg')).toHaveText('האימייל או הסיסמה שגויים.');
  await expect(page.locator('#editor-view')).toBeHidden();
});

test('a script written on one device appears on another device of the same user', async ({ browser }) => {
  const title = `שיעור ${uid()}`;
  const desktop = await (await browser.newContext({ locale: 'he-IL' })).newPage();
  await signIn(desktop, A);
  await addScript(desktop, title, 'טקסט שנכתב במחשב');

  const phone = await (await browser.newContext({ locale: 'he-IL', viewport: { width: 390, height: 800 } })).newPage();
  await signIn(phone, A);
  await phone.locator('#script-list button', { hasText: title }).click();
  await expect(phone.locator('#script')).toHaveValue('טקסט שנכתב במחשב');
  await phone.locator('#start').click();
  await expect(phone.locator('#text')).toContainText('טקסט שנכתב במחשב');
});

test('one user never sees another user\'s scripts', async ({ browser }) => {
  const title = `סודי ${uid()}`;
  const a = await (await browser.newContext({ locale: 'he-IL' })).newPage();
  await signIn(a, A);
  await addScript(a, title, 'רק של משתמש א');

  const b = await (await browser.newContext({ locale: 'he-IL' })).newPage();
  await signIn(b, B);
  await expect(b.locator('#script-list')).not.toContainText(title);
  await expect(b.locator('#user-email')).toHaveText(B.email);
});

test('service: no token is refused, and a user cannot read, change or delete another user\'s script', async ({ request }) => {
  const id = uid();
  const ta = await token(request, A);
  const tb = await token(request, B);

  expect((await scripts(request, null)).status()).toBe(401);
  expect((await scripts(request, 'made-up-token')).status()).toBe(401);
  expect((await scripts(request, null, 'PUT', { scripts: [{ id, title: 'x', text: 'x' }] })).status()).toBe(401);

  await scripts(request, ta, 'PUT', { scripts: [{ id, title: 'של א', text: 'התוכן של א' }] });

  const seenByB = (await (await scripts(request, tb)).json()).scripts;
  expect(seenByB.find((s) => s.id === id)).toBeUndefined();
  expect(JSON.stringify(seenByB)).not.toContain('התוכן של א');

  // B uses A's script id to overwrite and to delete: both land in B's own space only.
  await scripts(request, tb, 'PUT', { scripts: [{ id, title: 'פריצה', text: 'נדרס', baseUpdatedAt: Date.now() + 1e6 }] });
  await scripts(request, tb, 'PUT', { scripts: [{ id, deleted: true, baseUpdatedAt: Date.now() + 1e6 }] });
  const stillA = (await (await scripts(request, ta)).json()).scripts.find((s) => s.id === id);
  expect(stillA).toMatchObject({ title: 'של א', text: 'התוכן של א', deleted: false });

  // Ids that try to climb out of the user's space are rejected.
  for (const bad of ['../aaaaaaaa-0000-4000-8000-000000000001/x', `aaaaaaaa-0000-4000-8000-000000000001/${id}`, 'A', '']) {
    expect((await scripts(request, tb, 'PUT', { scripts: [{ id: bad, title: 't', text: 't' }] })).status()).toBe(400);
  }
});

test('service: editing the same script on two devices keeps both versions', async ({ request }) => {
  const id = uid();
  const t = await token(request, A);
  const first = (await (await scripts(request, t, 'PUT', { scripts: [{ id, title: 'שיעור', text: 'מקור' }] })).json()).scripts[0];
  await new Promise((r) => setTimeout(r, 5));
  await scripts(request, t, 'PUT', { scripts: [{ id, title: 'שיעור', text: 'גרסת המחשב', baseUpdatedAt: first.updatedAt }] });
  const res = (await (await scripts(request, t, 'PUT', {
    scripts: [{ id, title: 'שיעור', text: 'גרסת הטלפון', baseUpdatedAt: first.updatedAt }],
  })).json()).scripts;
  expect(res.find((s) => s.id === id).text).toBe('גרסת המחשב');
  expect(res.find((s) => s.conflictOf === id).text).toBe('גרסת הטלפון');
});

test('deleting on one device removes the script on the other', async ({ browser }) => {
  const title = `למחיקה ${uid()}`;
  const one = await (await browser.newContext({ locale: 'he-IL' })).newPage();
  await signIn(one, A);
  await addScript(one, title, 'יימחק');
  const two = await (await browser.newContext({ locale: 'he-IL' })).newPage();
  await signIn(two, A);
  await expect(two.locator('#script-list')).toContainText(title);

  await one.locator('#delete-script').click();
  await expect(one.locator('#delete-script')).toHaveText('ללחוץ שוב למחיקה');
  await one.locator('#delete-script').click();
  await expect(one.locator('#sync-state')).toHaveText('מסונכרן');
  await two.reload();
  await expect(two.locator('#sync-state')).toHaveText('מסונכרן');
  await expect(two.locator('#script-list')).not.toContainText(title);
});

test('signing out clears the screen, and the next user on the same device starts clean', async ({ page }) => {
  const title = `של א ${uid()}`;
  await signIn(page, A);
  await addScript(page, title, 'טקסט פרטי של א');
  await page.locator('#logout').click();
  await expect(page.locator('#auth-view')).toBeVisible();
  await expect(page.locator('#script')).toHaveValue('');
  await expect(page.locator('#script-list')).toBeEmpty();

  await page.locator('#login-email').fill(B.email);
  await page.locator('#login-password').fill(B.password);
  await page.locator('#login-form button[type=submit]').click();
  await expect(page.locator('#sync-state')).toHaveText('מסונכרן');
  await expect(page.locator('#script-list')).not.toContainText(title);
  await expect(page.locator('body')).not.toContainText('טקסט פרטי של א');
});

test('without a connection the saved scripts still open and can be read', async ({ browser }) => {
  const title = `אופליין ${uid()}`;
  const ctx = await browser.newContext({ locale: 'he-IL' });
  const page = await ctx.newPage();
  await signIn(page, A);
  await addScript(page, title, 'קריאה בלי רשת');
  await page.route('**/.netlify/functions/**', (r) => r.abort());
  await page.locator('#script').fill('קריאה בלי רשת, עם תיקון');
  await expect(page.locator('#sync-state')).toHaveText('אין חיבור – השינויים נשמרים במכשיר');
  await page.locator('#start').click();
  await expect(page.locator('#text')).toContainText('עם תיקון');
  await page.keyboard.press('Escape');
  await page.unroute('**/.netlify/functions/**');
  await expect(page.locator('#sync-state')).toHaveText('מסונכרן', { timeout: 30_000 });
});
