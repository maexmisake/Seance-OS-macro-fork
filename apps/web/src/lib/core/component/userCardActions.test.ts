/**
 * @vitest-environment jsdom
 */

import { createRoot } from 'solid-js';
import { expect, it, vi } from 'vitest';
import { type UserCardTarget, useUserCardActions } from './userCardActions';

const { leftOut } = vi.hoisted(() => {
  vi.stubEnv('VITE_SEANCE_OFF', 'agents channels crm');
  return { leftOut: vi.fn(() => () => []) };
});

vi.mock('@app/features/agent-screen/screen-user-action', () => ({
  createScreenUserCardAction: leftOut,
}));
vi.mock('@app/features/crm/crm-user-action', () => ({
  createCrmUserCardActions: leftOut,
}));
vi.mock('@app/features/settings/bot-settings-user-action', () => ({
  createBotSettingsUserCardAction: leftOut,
}));
vi.mock('@components/app/split-layout/layout', () => ({
  useSplitLayout: () => ({ popoverSplit: vi.fn() }),
}));
vi.mock('@core/context/user', () => ({
  useUserId: () => () => 'macro|me@example.com',
}));
vi.mock('@core/user', () => ({
  getShownEmailFor: (_id: string | undefined, email?: string) => email,
  useIsConnectedSecondaryInbox: () => () => false,
}));
vi.mock('@core/util/open-direct-message', () => ({
  useOpenDirectMessage: () => vi.fn(),
}));

const actionsFor = (target: UserCardTarget) =>
  createRoot((dispose) => {
    const ids = useUserCardActions(() => target)().map(({ id }) => id);
    dispose();
    return ids;
  });

it('offers nothing of the features a build leaves out, and reads nothing for them', () => {
  expect(
    actionsFor({
      displayName: 'Jane Doe',
      email: 'jane@example.com',
      id: 'macro|jane@example.com',
    })
  ).toEqual(['copy-email', 'copy-name', 'assign-task']);
  // An agent named in older work: there is nothing left to hand a task to.
  expect(
    actionsFor({
      displayName: 'Cursor',
      id: 'bot|00000000-0000-0000-0000-00000000c5c5',
    })
  ).toEqual(['copy-name']);
  expect(leftOut).not.toHaveBeenCalled();
});
