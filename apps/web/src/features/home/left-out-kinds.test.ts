import { expect, it, vi } from 'vitest';
import { HOME_TYPE_FILTER_GROUPS } from './home-facets';
import { homeTabSearchCodec } from './home-tab-search';
import { normalizeHomeFacets } from './persistence';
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

it('forgets a filter or tab saved before its kind was left out', () => {
  expect(normalizeHomeFacets({ type: ['email', 'github'] })).toEqual({});
  expect(normalizeHomeFacets({ type: ['email', 'tasks'] })).toEqual({
    type: ['tasks'],
  });
  expect(normalizeHomeFacets({ type: ['none'] })).toEqual({ type: ['none'] });
  expect(homeTabSearchCodec.parse({ tab: ['noise'] }).value.tab).toBe('signal');
});
