import { SETTINGS_TAB_GROUPS } from '@core/constant/settingsTabsConfig';
import { expect, it, vi } from 'vitest';
import { OFFERED_NOTIFICATION_GROUPS } from './notification-groups';
import { searchSettings } from './settings-search';

vi.hoisted(() =>
  vi.stubEnv('VITE_SEANCE_OFF', 'agents calendar channels email')
);

it('offers no notification of a left-out feature, and no empty group', () => {
  const types = OFFERED_NOTIFICATION_GROUPS.flatMap((group) =>
    group.events.map((event) => event.type)
  );
  // A whole group.
  expect(types).not.toContain('new_email');
  // One event of a group that stays.
  expect(types).not.toContain('document_mention');
  expect(types).toContain('commented_on_document');
  // The only event of its group.
  expect(types).not.toContain('password_access_requested');
  expect(
    OFFERED_NOTIFICATION_GROUPS.filter((group) => !group.events.length)
  ).toEqual([]);
});

it('finds only what the Notifications page still has', () => {
  const found = (query: string) =>
    searchSettings(SETTINGS_TAB_GROUPS, query)
      .filter((result) => result.tab === 'Notifications')
      .map((result) => result.title);
  expect(found('email digest')).toEqual([]);
  expect(found('channel')).toEqual([]);
  expect(found('assignments')).toEqual(['Assignments · Tasks']);
});
