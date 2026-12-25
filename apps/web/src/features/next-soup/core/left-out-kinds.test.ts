import { expect, it, vi } from 'vitest';
import {
  type SearchOperatorValues,
  searchOperatorCompletions,
} from './search-operator-completions';

vi.hoisted(() =>
  vi.stubEnv('VITE_SEANCE_OFF', 'agents calendar calls channels email')
);

const VALUES: SearchOperatorValues = {
  people: [{ email: 'ana@example.com', name: 'Ana Lima' }],
  tags: ['Finance'],
  inboxes: ['me@example.com', 'team@example.com'],
  ownInboxes: ['me@example.com'],
  channels: [{ id: 'c1', name: 'launch' }],
};

const inserts = (text: string) =>
  searchOperatorCompletions(text, VALUES).map((row) => row.insert);

it('suggests only operators that find something this build has', () => {
  for (const text of [
    'from',
    'from:',
    'in:',
    'inbox:',
    'unread',
    'status:mis',
    'type:mee',
    'type:ag',
    'type:mai',
  ])
    expect(inserts(text), text).toEqual([]);
  expect(inserts('type:')).toEqual([
    'type:task',
    'type:doc',
    'type:folder',
    'type:markdown',
    'type:canvas',
    'type:spreadsheet',
    'type:code',
    'type:image',
  ]);
  expect(inserts('status:in_')).toEqual([
    'status:in_progress',
    'status:in_review',
  ]);
  expect(inserts('assignee:')).toEqual([
    'assignee:me',
    'assignee:ana@example.com',
  ]);
});
