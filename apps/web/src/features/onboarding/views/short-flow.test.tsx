import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type OnboardingStep, restoreOnboardingStep } from '../core/steps';
import { saveSignupDraft, saveStep } from '../primitives/flow-storage';
import {
  FAKE_VIEWER_ID,
  type FakeOnboardingWorld,
} from '../tests/fake-onboarding-context';
import { renderInviteOfferStub } from '../tests/invite-offer-stub';
import {
  renderWithFakeOnboarding,
  stubOnboardingBrowser,
} from '../tests/render';
import { OnboardingFlowView } from './onboarding-flow-view';

// Before the steps above load, because a build's scope never changes.
vi.hoisted(() =>
  vi.stubEnv('VITE_SEANCE_OFF', 'automations billing email integrations teams')
);

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  stubOnboardingBrowser();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(
  world: Partial<FakeOnboardingWorld> = {},
  resume?: OnboardingStep
) {
  if (resume) saveStep(FAKE_VIEWER_ID, resume);
  const navigate = vi.fn();
  const { fake } = renderWithFakeOnboarding(
    () => (
      <OnboardingFlowView
        next={undefined}
        checkoutReturn={undefined}
        onNavigate={navigate}
        onRedirect={() => 'page-leaving'}
        onSignedOut={() => {}}
        renderInviteOffer={renderInviteOfferStub}
      />
    ),
    world
  );
  return { fake, navigate };
}

const click = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));

it('asks for a workspace name and nothing else, then opens Home', async () => {
  const { fake, navigate } = setup();

  // No invites, no domain switches, no way back to a step that is not there.
  await screen.findByRole('button', { name: 'Create workspace' });
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  expect(screen.queryAllByRole('switch')).toEqual([]);
  expect(
    screen.queryByRole('button', { name: 'Back to previous step' })
  ).toBeNull();
  await click('Create workspace');

  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/home'));
  expect(navigate).toHaveBeenCalledOnce();
  // The viewer's colleagues are not invited, told about the team or let in.
  expect(fake.calls()).toEqual([
    'createTeam:Acme::closed',
    'completeOnboarding',
  ]);
});

it('sets up a team for a personal address too', async () => {
  const { fake, navigate } = setup({
    record: { status: 'active', suggestedTeamDomain: undefined },
  });

  fireEvent.input(await screen.findByRole('textbox'), {
    target: { value: 'Home' },
  });
  await click('Create workspace');

  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/home'));
  expect(fake.calls()).toContain('createTeam:Home::closed');
});

it('finishes after a reload that found the team already created', async () => {
  const { fake, navigate } = setup(
    { teams: [{ name: 'Acme', ownerId: FAKE_VIEWER_ID }] },
    'team'
  );

  await click('Continue');

  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/home'));
  expect(fake.calls()).toEqual(['completeOnboarding']);
});

it('lets someone try again when finishing fails', async () => {
  const { fake, navigate } = setup({ failures: { completion: 'Offline' } });
  await click('Create workspace');
  await waitFor(() => expect(fake.notifications()).toHaveLength(1));
  expect(navigate).not.toHaveBeenCalled();

  fake.update((draft) => {
    draft.failures = {};
  });
  await click('Continue');

  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/home'));
});

it('resumes a sign-up that left for a step that is not there', async () => {
  saveSignupDraft({
    step: 'work',
    authenticating: true,
    provider: 'google',
  });
  setup({}, 'tools');
  expect(
    await screen.findByRole('button', { name: 'Create workspace' })
  ).toBeTruthy();
});

it.each([
  'welcome',
  'email',
  'work',
  'connect-linear',
  'tools',
  'building',
  'plan',
  'routines',
])('opens the team step for someone who stopped at %s', (saved) => {
  expect(restoreOnboardingStep(saved)).toBe('team');
});

it('opens the team step for links and checkouts of a step that is not there', () => {
  expect(restoreOnboardingStep(undefined, false, 'plan')).toBe('team');
  expect(restoreOnboardingStep('team', true)).toBe('team');
});
