import { createRoot } from 'solid-js';
import { expect, it, vi } from 'vitest';
import { INBOX_CATEGORIES } from '../core/inbox-filters';
import { type InboxUnreadCount, unreadRows } from '../core/inbox-unread';
import { createInboxFilters } from './inbox-filters';

vi.hoisted(() =>
  vi.stubEnv(
    'VITE_SEANCE_OFF',
    'account-managers agents calendar channels crm email machines reviews sharing teams'
  )
);

it('asks the server for the kinds that stay, not for every kind it has', () => {
  expect(INBOX_CATEGORIES).toEqual(['mentions', 'comments', 'tasks']);
  createRoot((dispose) => {
    const filters = createInboxFilters({ read: () => null, write: () => {} });
    expect(filters.scope()).toEqual({
      rowTypes: [
        'discussion_mention',
        'discussion_messages',
        'discussion_thread',
        'task',
      ],
      allKinds: false,
      unreadOnly: false,
    });
    dispose();
  });
});

it('counts only the kinds that stay as unread', () => {
  const unread = (type: InboxUnreadCount['type']): InboxUnreadCount => ({
    type,
    passwordRequests: false,
    count: 1,
  });
  expect(
    unreadRows([unread('task'), unread('email'), unread('other')], {
      passwords: true,
    })
  ).toBe(1);
});
