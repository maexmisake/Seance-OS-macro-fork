import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => vi.stubEnv('VITE_SEANCE_OFF', 'channels crm email'));

import { offeredSources } from './offered-sources';

describe('offeredSources', () => {
  it('drops the sources this build leaves out', () => {
    expect(offeredSources(['users', 'emails', 'crm'])).toEqual(['users']);
  });

  it('spells out the default list, without the opt-in rows', () => {
    expect(offeredSources(undefined)?.toSorted()).toEqual([
      'agentSessions',
      'all',
      'bookingLinks',
      'calendarEvents',
      'dates',
      'documents',
      'externalChats',
      'openTabs',
      'routines',
      'users',
    ]);
  });

  it('returns a list with nothing left out as it is', () => {
    const sources = ['users', 'databaseRows'] as const;
    const listed = [...sources];
    expect(offeredSources(listed)).toBe(listed);
  });
});
