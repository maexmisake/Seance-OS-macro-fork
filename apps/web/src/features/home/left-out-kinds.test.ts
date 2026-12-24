import { expect, it, vi } from 'vitest';
import { HOME_TYPE_FILTER_GROUPS } from './home-facets';
import { homeWorkFeedScope } from './work-feed/home-scope';

vi.hoisted(() =>
  vi.stubEnv('VITE_SEANCE_OFF', 'agents calendar channels email reviews')
);

it('lists and filters by only the kinds this build has', () => {
  expect(homeWorkFeedScope(undefined)?.types).toEqual([
    'document',
    'task',
    'project',
    'initiative',
  ]);
  expect(HOME_TYPE_FILTER_GROUPS[0]?.options.map(({ id }) => id)).toEqual([
    'documents',
    'tasks',
    'folders',
    'initiatives',
  ]);
});
