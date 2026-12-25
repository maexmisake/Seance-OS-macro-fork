import { cleanup, render } from '@solidjs/testing-library';
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { readContactDirectory } from './directory';
import { createContactDirectoryList } from './directory-list';

vi.mock('./backfill', () => ({ loadContactCheckpoint: vi.fn() }));
vi.mock('@service-storage/graphql-contacts', () => ({
  fetchContactDirectoryPage: vi.fn(),
}));

const build = vi.hoisted(() => ({ selfHosted: true }));
vi.mock('@core/constant/seanceScope', async (original) => ({
  ...(await original<typeof import('@core/constant/seanceScope')>()),
  get SELF_HOSTED() {
    return build.selfHosted;
  },
  hasFeature: () => !build.selfHosted,
}));

afterEach(cleanup);

const supportMailbox = 'help@';
const people = [
  'me@example.com',
  `${supportMailbox}macro.com`,
  'helper@agents.macro.invalid',
  'mate@notmacro.com',
];

/** The addresses an account made with Macro's support chat is offered. */
async function offered(eligible?: (user: { id: string }) => boolean) {
  const reader: typeof readContactDirectory = async (
    _viewer,
    _host,
    request
  ) => ({
    query: request.query,
    source: 'cache',
    sync: 'snapshot',
    offline: false,
    users: people.map((email) => ({
      id: `macro|${email}`,
      email,
      name: email,
    })),
    nextCursor: null,
  });
  let list: ReturnType<typeof createContactDirectoryList> | undefined;
  function Harness() {
    list = createContactDirectoryList(
      () => ({ userId: 'macro|me@example.com' }),
      reader,
      () => true,
      { eligible }
    );
    return null;
  }
  render(() => (
    <QueryClientProvider client={new QueryClient()}>
      <Harness />
    </QueryClientProvider>
  ));
  await vi.waitFor(() => expect(list?.data()).toBeDefined());
  return list?.data()?.users.map((user) => user.email);
}

it("leaves Macro's support staff out of a self-hosted installation", async () => {
  build.selfHosted = true;
  expect(await offered()).toEqual(['me@example.com', 'mate@notmacro.com']);
  expect(await offered((user) => !user.id.includes('me@'))).toEqual([
    'mate@notmacro.com',
  ]);
});

it("lists everybody in Macro's own service", async () => {
  build.selfHosted = false;
  expect(await offered()).toEqual(people);
});
