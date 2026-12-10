/**
 * Critical journey 2: GitHub access is only reported active after GitHub confirms acceptance, only
 * reported revoked after GitHub confirms removal, and offboarding reports what is still pending.
 */
import { expect, test } from '@playwright/test';
import { API, createTeam, expectNoFailedApiCalls } from './helpers.js';

const controls = {
  accept: (user: string) => fetch(`${API}/__e2e/accept/${user}`, { method: 'POST' }),
  cycle: () => fetch(`${API}/__e2e/cycle`, { method: 'POST' }),
  github: async () =>
    (await fetch(`${API}/__e2e/github`)).json() as Promise<{
      collaborators: string[];
      invitations: string[];
    }>,
};

test('GitHub provisioning, confirmed revocation and offboarding', async ({ browser }) => {
  const { admin, manager, employee, employeeId, base } = await createTeam(browser);
  const assertNoServerErrors = await expectNoFailedApiCalls([admin, manager, employee]);
  const username = `eli-${Date.now().toString(36)}`;

  // Admin connects a repository and stores a token, then checks it works.
  await admin.getByRole('link', { name: 'Resources' }).click();
  await admin.getByRole('button', { name: 'Add a resource' }).click();
  await admin.getByLabel('Name', { exact: true }).fill('Platform repo');
  await admin.getByLabel('How access is delivered').selectOption('direct');
  await expect(admin.getByLabel('Permission levels')).toHaveValue('pull, push');
  await admin.getByLabel('Owner').fill('acme-labs');
  await admin.getByLabel('Repository').fill('platform');
  await admin.getByRole('button', { name: 'Add resource' }).last().click();
  await admin.getByRole('button', { name: 'Manage credential for Platform repo' }).click();
  await admin.getByLabel('Credential', { exact: true }).fill('github_pat_e2e_token_0123456789');
  await admin.getByRole('button', { name: 'Save credential' }).click();
  await expect(admin.getByText('Credential saved as version 1')).toBeVisible();
  await admin.getByRole('button', { name: 'Test connection' }).click();
  await expect(
    admin.getByText('GitHub accepted the token and can see the repository.'),
  ).toBeVisible();
  await admin.keyboard.press('Escape');

  // Employee requests with a GitHub username; manager approves.
  await employee.getByRole('link', { name: 'Resources' }).click();
  await employee.getByRole('button', { name: 'Request access' }).click();
  await employee.getByLabel('GitHub username').fill('not a valid name!');
  await employee.getByLabel('Reason').fill('Need to review pull requests');
  await employee.getByRole('button', { name: 'Send request' }).click();
  await expect(employee.getByText('is not a valid GitHub username')).toBeVisible();
  await employee.getByLabel('GitHub username').fill(username);
  await employee.getByRole('button', { name: 'Send request' }).click();
  await expect(employee.getByText('Pending review').first()).toBeVisible();
  await manager.getByRole('link', { name: /Approvals/ }).click();
  await manager.reload();
  await manager.getByRole('button', { name: 'Review' }).click();
  await manager.getByRole('button', { name: 'Approve request' }).click();
  await expect(manager.getByText('Request approved')).toBeVisible();

  // Invitation sent, but access is NOT active until the person accepts on GitHub.
  await controls.cycle();
  await employee.getByRole('link', { name: 'My access' }).click();
  await employee.reload();
  await expect(employee.getByText('Waiting for provider')).toBeVisible();
  await expect(employee.getByText(`GitHub invited @${username}`)).toBeVisible();
  await expect(employee.getByText('Active', { exact: true })).toHaveCount(0);
  expect((await controls.github()).invitations).toEqual([username]);

  await controls.accept(username);
  await controls.cycle();
  await employee.reload();
  await expect(employee.getByText('Active', { exact: true })).toBeVisible();
  expect((await controls.github()).collaborators).toContain(username);

  // Offboarding: signed out of the workspace at once, GitHub removal pending until confirmed.
  await admin.getByRole('link', { name: 'People' }).click();
  await admin.getByRole('button', { name: 'Offboard Eli Employee' }).click();
  await admin.getByRole('button', { name: 'Offboard Eli' }).click();
  await expect(admin.getByText(/can no longer sign in to this workspace/)).toBeVisible();
  await expect(admin.getByText(/1 GitHub removal is in progress/)).toBeVisible();
  expect((await controls.github()).collaborators).toContain(username);

  await employee.goto(`/w/${base.split('/')[2]}`);
  await expect(employee).not.toHaveURL(new RegExp(`/w/${base.split('/')[2]}`));

  // The worker removes them, and only then does the grant read as revoked.
  await controls.cycle();
  expect((await controls.github()).collaborators).not.toContain(username);
  await admin.getByRole('button', { name: 'Done' }).click();
  await admin.getByRole('link', { name: 'Active access' }).click();
  await admin.getByLabel('Filter by status').selectOption('revoked');
  await expect(admin.getByText('Eli Employee')).toBeVisible();
  await admin.getByRole('link', { name: 'Audit log' }).click();
  await expect(admin.getByText('grant.revocation_confirmed').first()).toBeVisible();
  await expect(admin.getByText('member.offboarded').first()).toBeVisible();
  expect(employeeId).toBeTruthy();
  await assertNoServerErrors();
});
