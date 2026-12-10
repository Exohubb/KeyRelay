/**
 * Tests the public landing page: sections, calls to action and the interactive role and delivery
 * pickers.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LandingPage } from './LandingPage';
import { SECTIONS } from './sections';

function renderLanding() {
  return render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe('LandingPage', () => {
  it('has a section for every entry in the navigation', () => {
    const { container } = renderLanding();
    for (const section of SECTIONS) {
      expect(container.querySelector(`#${section.id}`), section.id).not.toBeNull();
    }
  });

  it('sends visitors to sign up and sign in', () => {
    renderLanding();
    const signUp = screen.getAllByRole('link', { name: /get started/i });
    expect(signUp.length).toBeGreaterThan(0);
    for (const link of signUp) expect(link).toHaveAttribute('href', '/signup');
    for (const link of screen.getAllByRole('link', { name: /^sign in$/i })) {
      expect(link).toHaveAttribute('href', '/login');
    }
  });

  it('shows what each role can do when picked', async () => {
    renderLanding();
    const user = userEvent.setup();
    const roles = screen.getByRole('group', { name: /choose a role/i });
    expect(within(roles).getByRole('radio', { name: 'Manager' })).toBeChecked();
    expect(screen.getByText(/sees only their own departments/i)).toBeInTheDocument();

    await user.click(within(roles).getByRole('radio', { name: 'Employee' }));
    expect(screen.getByText(/cannot review, revoke or change anything/i)).toBeInTheDocument();
    expect(screen.queryByText(/sees only their own departments/i)).not.toBeInTheDocument();
  });

  it('switches delivery methods with the arrow keys', async () => {
    renderLanding();
    const user = userEvent.setup();
    const tabs = screen.getByRole('tablist', { name: /delivery methods/i });
    const gateway = within(tabs).getByRole('tab', { name: 'API gateway' });
    expect(gateway).toHaveAttribute('aria-selected', 'true');

    gateway.focus();
    await user.keyboard('{ArrowRight}');
    const github = within(tabs).getByRole('tab', { name: 'GitHub' });
    expect(github).toHaveAttribute('aria-selected', 'true');
    expect(github).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('GitHub');

    await user.keyboard('{End}');
    expect(within(tabs).getByRole('tab', { name: 'Credential vault' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
