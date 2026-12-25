import { expect, it, vi } from 'vitest';

vi.hoisted(() =>
  vi.stubEnv(
    'VITE_SEANCE_OFF',
    'agents automations calls channels crm email forms skills'
  )
);

import { searchStarterApplies } from '../mobile/search-starters';
import { entitySearchBuckets } from '../queries/entity-search';

it('lists only the kinds this build has', () => {
  expect(entitySearchBuckets('all', { typed: true })?.toSorted()).toEqual([
    'database',
    'document',
    'initiative',
    'note',
    'project',
    'snippet',
    'task',
  ]);
  expect(entitySearchBuckets('documents', { typed: true })).not.toContain(
    'form'
  );
});

it('gives a category with no kinds left no list, rather than an empty one', () => {
  for (const category of ['channels', 'dms', 'chats', 'people'] as const)
    expect(
      entitySearchBuckets(category, { typed: true, alsoList: ['dm'] }),
      category
    ).toBeUndefined();
});

it('offers only the search starters that still find something', () => {
  const offered = (['from', 'type', 'tag', 'date', 'unread'] as const).filter(
    (starter) => searchStarterApplies('', starter)
  );
  expect(offered).toEqual(['type', 'tag']);
});
