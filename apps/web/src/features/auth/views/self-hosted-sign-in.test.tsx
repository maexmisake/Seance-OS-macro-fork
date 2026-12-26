import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithFakeAuth } from '../tests/render';
import { AuthView } from './auth-view';

// Before the view above loads, because a build's scope never changes.
vi.hoisted(() => vi.stubEnv('VITE_SEANCE_OFF', 'email'));

afterEach(cleanup);

const passphrase = 'a local test phrase';

function renderLogin(existing = false) {
  return renderWithFakeAuth(
    () => (
      <AuthView
        intent="signup"
        showApple={false}
        showMicrosoft
        compact={false}
        signedIn={() => <p>Workspace open</p>}
      />
    ),
    { passwordAccounts: existing ? { owner: passphrase } : {} }
  ).fake;
}

function fill(label: string, value: string) {
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
}

it('creates the first owner and confirms the password before sending it', async () => {
  const fake = renderLogin();
  const create = await screen.findByRole('button', { name: 'Create account' });
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(screen.queryAllByRole('link')).toEqual([]);
  expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe(
    'new-password'
  );
  fill('Username', 'owner');
  fill('Password', passphrase);
  fill('Confirm password', 'different');
  fireEvent.click(create);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'do not match'
  );
  expect(fake.calls()).not.toContain('setup');
  fill('Confirm password', passphrase);
  fireEvent.click(create);
  await screen.findByText('Workspace open');
  await waitFor(() => expect(fake.calls()).toContain('completeLogin'));
});

it('only signs in after setup, even on a signup URL', async () => {
  renderLogin(true);
  const login = await screen.findByRole('button', { name: 'Sign in' });
  expect(screen.queryByText('Create account')).toBeNull();
  expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe(
    'current-password'
  );
  fill('Username', 'owner');
  fill('Password', 'wrong');
  fireEvent.click(login);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Check your username'
  );
  fill('Password', passphrase);
  fireEvent.click(login);
  await screen.findByText('Workspace open');
});

it('switches to login if another tab created the owner', async () => {
  const fake = renderLogin();
  const create = await screen.findByRole('button', { name: 'Create account' });
  fake.update((draft) => {
    draft.passwordAccounts.owner = passphrase;
  });
  fill('Username', 'second');
  fill('Password', passphrase);
  fill('Confirm password', passphrase);
  fireEvent.click(create);
  await screen.findByRole('button', { name: 'Sign in' });
  expect(screen.queryByLabelText('Confirm password')).toBeNull();
  expect(screen.queryByText('Workspace open')).toBeNull();
  expect(fake.calls()).not.toContain('completeLogin');
});
