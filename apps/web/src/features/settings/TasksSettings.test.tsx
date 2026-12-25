import type { PatchTaskSettingsRequest } from '@service-properties/generated/schemas/patchTaskSettingsRequest';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { TasksSettings } from './TasksSettings';

const build = vi.hoisted(() => ({ teams: false }));
vi.mock('@core/constant/seanceScope', async (original) => ({
  ...(await original<typeof import('@core/constant/seanceScope')>()),
  hasFeature: () => build.teams,
}));
vi.mock('@app/lib/analytics/posthog', async (original) => ({
  ...(await original<typeof import('@app/lib/analytics/posthog')>()),
  useFeatureFlag: () => () => ({ enabled: false, loading: false }),
}));

const save = vi.hoisted(() =>
  vi.fn<(to: PatchTaskSettingsRequest) => Promise<void>>()
);
const rule = { prevent_completing_blocked_tasks: false, can_edit: true };
vi.mock('@queries/properties/task-settings', () => ({
  useTaskSettingsQuery: () => ({
    data: {
      personal: { ...rule, scope: 'personal' },
      team: { ...rule, scope: 'team', team_id: 'workspace' },
    },
    isSuccess: true,
  }),
  usePatchTaskSettingsMutation: () => ({ mutateAsync: save }),
}));

afterEach(() => {
  cleanup();
  save.mockReset();
});

/** Turns on the last switch of the page: which rules are saved. */
async function saved() {
  render(() => <TasksSettings />);
  const switches = screen.getAllByRole('switch');
  fireEvent.click(switches[switches.length - 1]);
  await vi.waitFor(() => expect(save.mock.lastCall?.[0].scope).toBe('team'));
  return {
    switches: switches.length,
    scopes: save.mock.calls.map(([to]) => to.scope),
  };
}

it('sets the rule for older personal tasks along with the only switch', async () => {
  build.teams = false;
  expect(await saved()).toEqual({ switches: 1, scopes: ['personal', 'team'] });
});

it('keeps a switch for each rule with teams', async () => {
  build.teams = true;
  expect(await saved()).toEqual({ switches: 2, scopes: ['team'] });
});
