/**
 * Critical journey 1: a resource goes from catalog to working API key to revoked access, across three
 * people in separate browser sessions, ending with a real call through the gateway.
 */
import { expect, test } from '@playwright/test';
import { API, createTeam, expectNoFailedApiCalls } from './helpers.js';

test('request, approval, gateway use and revocation', async ({ browser }) => {
  const { admin, manager, employee, orgId, base } = await createTeam(browser);
  const assertNoServerErrors = await expectNoFailedApiCalls([admin, manager, employee]);

  // Admin adds a gateway resource and its credential in the UI.
  await admin.getByRole('link', { name: 'Resources' }).click();
  await admin.getByRole('button', { name: 'Add a resource' }).click();
  await admin.getByLabel('Name', { exact: true }).fill('Gemini API');
  await admin.getByLabel('Permission levels').fill('read');
  await admin.getByRole('button', { name: 'Add resource' }).last().click();
  await expect(admin.getByText('Add a credential before people can request this.')).toBeVisible();

  // Until a credential exists, nobody can ask for it.
  await employee.getByRole('link', { name: 'Resources' }).click();
  await expect(employee.getByText('Not available yet')).toBeVisible();

  await admin.getByRole('button', { name: 'Manage credential for Gemini API' }).click();
  await admin.getByLabel('Credential', { exact: true }).fill('AIza-e2e-company-key-0123456789');
  await admin.getByRole('button', { name: 'Save credential' }).click();
  await expect(admin.getByText('Credential saved as version 1')).toBeVisible();
  await expect(admin.getByText('AIza-e2e')).toHaveCount(0);
  await admin.keyboard.press('Escape');

  // Admins manage the platform and never use access: no request button, no "My access" page, and
  // the Usage page only shows people's usage.
  await expect(admin.getByRole('button', { name: 'Request access' })).toHaveCount(0);
  await expect(admin.getByRole('columnheader', { name: 'Your access' })).toHaveCount(0);
  await expect(admin.getByRole('link', { name: 'My access' })).toHaveCount(0);
  await admin.getByRole('link', { name: 'Usage' }).click();
  await expect(admin.getByRole('heading', { name: 'Usage by person' })).toBeVisible();
  await expect(admin.getByRole('heading', { name: 'Your usage' })).toHaveCount(0);
  await admin.goto(`/w/${orgId}/my-access`);
  await expect(admin.getByText('You do not have access to this page')).toBeVisible();
  await admin.getByRole('link', { name: 'Resources' }).click();

  // Employee requests; the reviewer is told.
  await employee.reload();
  await employee.getByRole('button', { name: 'Request access' }).click();
  await employee.getByLabel('Reason').fill('Prototype for the quarterly demo');
  await employee.getByRole('button', { name: 'Send request' }).click();
  await expect(employee.getByText('Pending review').first()).toBeVisible();

  await manager.reload();
  await expect(manager.getByRole('link', { name: /Approvals 1/ })).toBeVisible({ timeout: 15_000 });
  await manager.getByRole('link', { name: /Approvals/ }).click();
  await manager.getByRole('button', { name: 'Review' }).click();
  await manager.getByLabel('Daily request limit').fill('5');
  await manager.getByRole('button', { name: 'Approve request' }).click();
  await expect(manager.getByText('Request approved')).toBeVisible();

  // Employee creates an API key and uses it through the gateway.
  await employee.getByRole('link', { name: 'My access' }).click();
  await employee.reload();
  await employee.getByRole('button', { name: 'API key' }).click();
  await employee.getByRole('button', { name: 'Create key' }).click();
  const key = (await employee.getByTestId('new-api-key').innerText()).trim();
  expect(key).toMatch(/^kr_live_/);
  await employee.getByRole('button', { name: 'I have saved it' }).click();

  const call = (apiKey: string) =>
    fetch(`${API}/gateway/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'gemini-flash-latest',
        messages: [{ role: 'user', content: 'ping' }],
      }),
    });
  const ok = await call(key);
  expect(ok.status).toBe(200);
  const body = await ok.text();
  expect(body).toContain('pong');
  expect(body).not.toContain('AIza-e2e');
  expect((await call('kr_live_' + 'z'.repeat(43))).status).toBe(401);

  // Usage appears for the employee and for their manager.
  await employee.getByRole('link', { name: 'Usage' }).click();
  await expect(employee.getByRole('img', { name: /1 requests in the last 7 days/ })).toBeVisible();
  await manager.getByRole('link', { name: 'Usage' }).click();
  await expect(manager.getByText('Eli Employee').first()).toBeVisible();

  // Admin revokes; the same key stops working immediately.
  await admin.getByRole('link', { name: 'Active access' }).click();
  await admin.getByRole('button', { name: /Revoke Eli Employee's access to Gemini API/ }).click();
  await admin.getByRole('button', { name: 'Revoke access' }).click();
  await expect(admin.getByText(/Revoked Eli Employee/)).toBeVisible();
  const refused = await call(key);
  expect(refused.status).toBe(403);

  // The audit trail recorded the whole story.
  await admin.getByRole('link', { name: 'Audit log' }).click();
  for (const action of [
    'grant.revoked',
    'virtual_key.created',
    'request.approved',
    'credential.created',
  ]) {
    await expect(admin.getByText(action, { exact: true }).first()).toBeVisible();
  }

  // The employee cannot reach reviewer pages, even by URL.
  await employee.goto(`/w/${orgId}/approvals`);
  await expect(employee.getByText('You do not have access to this page')).toBeVisible();
  expect(base).toContain(orgId);
  await assertNoServerErrors();
});
