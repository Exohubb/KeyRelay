/**
 * Shared helpers for end-to-end tests: unique accounts, signing up through the UI, and calling the
 * API from inside a signed-in page for setup that is not itself under test.
 */
import { expect, type Browser, type Page } from '@playwright/test';

export const PASSWORD = 'correct-horse-battery';
export const API = 'http://127.0.0.1:4100';
const run = Date.now().toString(36);
let counter = 0;
export const uniqueEmail = (label: string) => `${label}.${run}.${counter++}@acme.test`;

export async function newPage(browser: Browser, width = 1280): Promise<Page> {
  return (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
}

export async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
}

export async function createWorkspace(page: Page, name: string): Promise<string> {
  await page.waitForURL('**/onboarding');
  await page.getByLabel('Workspace name').fill(name);
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await page.waitForURL(/\/w\/[a-f0-9]{24}$/);
  return new URL(page.url()).pathname.split('/')[2]!;
}

export async function joinViaInvite(page: Page, inviteUrl: string, name: string, email: string) {
  await page.goto(new URL(inviteUrl).pathname);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: /^Join / }).click();
  await page.waitForURL(/\/w\/[a-f0-9]{24}$/);
}

/** Calls the API as the signed-in user of `page`, with the CSRF token the app would send. */
export function api<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ([method, path, body]) => {
      const me = await (await fetch('/api/v1/auth/me', { credentials: 'include' })).json();
      const response = await fetch(`/api/v1${path}`, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.data.csrfToken },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = response.status === 204 ? null : await response.json();
      if (!response.ok)
        throw new Error(`${method} ${path} -> ${response.status} ${JSON.stringify(json)}`);
      return json?.data;
    },
    [method, path, body] as const,
  ) as Promise<T>;
}

/** An admin, a manager of Engineering and an employee in Engineering, each in their own browser session. */
export async function createTeam(browser: Browser) {
  const admin = await newPage(browser);
  const manager = await newPage(browser);
  const employee = await newPage(browser);
  const emails = {
    admin: uniqueEmail('ada'),
    manager: uniqueEmail('mia'),
    employee: uniqueEmail('eli'),
  };

  await signUp(admin, 'Ada Admin', emails.admin);
  const orgId = await createWorkspace(admin, 'Acme Labs');
  const base = `/orgs/${orgId}`;
  const managerInvite = await api<{ inviteUrl: string }>(admin, 'POST', `${base}/invitations`, {
    email: emails.manager,
    role: 'manager',
  });
  const employeeInvite = await api<{ inviteUrl: string }>(admin, 'POST', `${base}/invitations`, {
    email: emails.employee,
    role: 'employee',
  });
  await joinViaInvite(manager, managerInvite.inviteUrl, 'Mia Manager', emails.manager);
  await joinViaInvite(employee, employeeInvite.inviteUrl, 'Eli Employee', emails.employee);

  const members = await api<{ userId: string; role: string }[]>(admin, 'GET', `${base}/members`);
  const managerId = members.find((m) => m.role === 'manager')!.userId;
  const employeeId = members.find((m) => m.role === 'employee')!.userId;
  const department = await api<{ id: string }>(admin, 'POST', `${base}/departments`, {
    name: 'Engineering',
    managerIds: [managerId],
  });
  await api(admin, 'PATCH', `${base}/members/${employeeId}`, { departmentId: department.id });
  return { admin, manager, employee, orgId, base, emails, employeeId };
}

export async function expectNoFailedApiCalls(pages: Page[]) {
  const failures: string[] = [];
  for (const page of pages) {
    page.on('response', (response) => {
      const status = response.status();
      if (
        status >= 400 &&
        response.url().includes('/api/') &&
        ![401, 403, 404, 409, 422, 429].includes(status)
      ) {
        failures.push(`${status} ${response.request().method()} ${response.url()}`);
      }
    });
  }
  return () => expect(failures, 'unexpected server errors during the journey').toEqual([]);
}
