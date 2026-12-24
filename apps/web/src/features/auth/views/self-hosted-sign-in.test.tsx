import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithFakeAuth } from '../tests/render';
import { AuthView } from './auth-view';

// Before the view above loads, because a build's scope never changes.
vi.hoisted(() => vi.stubEnv('VITE_SEANCE_OFF', 'email'));

afterEach(cleanup);

it('opens on the email form, the only way in, and signs a new person up', async () => {
  const { fake } = renderWithFakeAuth(() => (
    <AuthView
      intent="signup"
      showApple={false}
      showMicrosoft
      compact={false}
      signedIn={(user) => <p data-testid="signed-in">{user().email}</p>}
    />
  ));

  // No provider to choose or go back to, and no terms of a company.
  const [email, ...otherFields] = await screen.findAllByRole('textbox');
  expect(otherFields).toEqual([]);
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(screen.queryAllByRole('link')).toEqual([]);

  fireEvent.input(email, { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  fireEvent.input(await screen.findByLabelText(/code/i), {
    target: { value: fake.world.code },
  });

  expect((await screen.findByTestId('signed-in')).textContent).toBe(
    'new@example.com'
  );
});
