import type { Item } from '@service-storage/generated/schemas/item';
import { createRoot, createSignal } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';

const [account, setAccount] = createSignal<
  { userId: string; session: number } | undefined
>({ userId: 'u1', session: 1 });

const mocks = vi.hoisted(() => ({
  invalidateDeletedItems: vi.fn(async () => {}),
  restoreEntity: vi.fn(async () => {}),
  permanentlyDeleteEntity: vi.fn(async () => {}),
  refreshFolders: vi.fn(async () => {}),
  query: {
    isPending: false,
    isFetching: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    error: null as unknown,
    data: { pages: [] as { items: Item[] }[] },
    fetchNextPage: vi.fn(async () => {}),
    refetch: vi.fn(async () => {}),
  },
}));

vi.mock('@queries/auth/use-query-account', () => ({
  useQueryAccount: () => account,
}));

vi.mock('@queries/auth/account-scope', () => ({
  currentQueryAccount: () => account(),
  isCurrentQueryAccount: (captured: { userId: string; session: number }) =>
    Boolean(
      account()?.userId === captured.userId &&
        account()?.session === captured.session
    ),
}));

vi.mock('@queries/storage/deleted', () => ({
  invalidateDeletedItems: mocks.invalidateDeletedItems,
  useDeletedItemsInfiniteQuery: () => mocks.query,
}));

vi.mock('@queries/storage/entity-mutations', () => ({
  restoreEntity: mocks.restoreEntity,
  permanentlyDeleteEntity: mocks.permanentlyDeleteEntity,
}));

vi.mock('@queries/storage/graphql-folders', () => ({
  refreshActiveGraphqlFoldersQueries: mocks.refreshFolders,
}));

import { createDriveTrashSource, toDriveTrashItem } from './drive-trash';

describe('drive-trash query adapter', () => {
  it('maps deleted documents, folders, and chats into DriveTrashItem', () => {
    const doc = {
      type: 'document',
      id: 'd1',
      name: 'Launch Plan.md',
      fileType: 'md',
      subType: { type: 'skill' },
      deletedAt: '2026-05-15T08:00:00Z',
      updatedAt: '2026-05-14T12:00:00Z',
      projectId: 'f1',
      owner: 'u1',
    } as unknown as Item;

    const folder = {
      type: 'project',
      id: 'f1',
      name: 'Launch',
      deletedAt: '2026-05-15T08:00:00Z',
      updatedAt: '2026-05-14T12:00:00Z',
      parentId: 'f0',
      userId: 'u1',
    } as unknown as Item;

    const chat = {
      type: 'chat',
      id: 'c1',
      name: 'Design review',
      deletedAt: '2026-05-15T08:00:00Z',
      updatedAt: '2026-05-14T12:00:00Z',
      projectId: null,
      userId: 'u1',
    } as unknown as Item;

    expect(toDriveTrashItem(doc)).toEqual({
      id: 'd1',
      itemType: 'document',
      name: 'Launch Plan.md',
      fileType: 'md',
      subType: 'skill',
      deletedAt: '2026-05-15T08:00:00Z',
      updatedAt: '2026-05-14T12:00:00Z',
      parentFolderId: 'f1',
      ownerId: 'u1',
    });

    expect(toDriveTrashItem(folder)).toEqual({
      id: 'f1',
      itemType: 'project',
      name: 'Launch',
      deletedAt: '2026-05-15T08:00:00Z',
      updatedAt: '2026-05-14T12:00:00Z',
      parentFolderId: 'f0',
      ownerId: 'u1',
    });

    expect(toDriveTrashItem(chat)).toEqual({
      id: 'c1',
      itemType: 'chat',
      name: 'Design review',
      deletedAt: '2026-05-15T08:00:00Z',
      updatedAt: '2026-05-14T12:00:00Z',
      parentFolderId: null,
      ownerId: 'u1',
    });

    expect(
      toDriveTrashItem({ type: 'unknown_future' } as unknown as Item)
    ).toBeUndefined();
  });

  it('restores and permanently deletes items while refreshing folders when needed', async () => {
    await createRoot(async (dispose) => {
      const database = {
        id: 'ledger',
        name: 'Ledger',
        type: 'database',
        ownerId: 'u1',
        grant: 'owner',
        deletedAt: '2026-05-16T08:00:00Z',
      } as const;
      const nextDatabases = vi.fn(async () => {});
      const [failed, setFailed] = createSignal<Error>();
      const [trashed, setTrashed] = createSignal(true);
      const source = createDriveTrashSource(() => true, {
        ...mocks.query,
        error: null,
        get fetchError() {
          return failed();
        },
        isPlaceholderData: false,
        hasNextPage: true,
        fetchNextPage: nextDatabases,
        refresh: async () => {
          setTrashed(false);
        },
        get data() {
          return {
            groups: undefined,
            entities: [
              ...(trashed() ? [database] : []),
              { ...database, id: 'other', ownerId: 'u2' },
              { ...database, id: 'live', deletedAt: undefined },
            ],
          };
        },
      });

      expect(source.items().map((item) => item.id)).toEqual(['ledger']);
      setFailed(new Error('Catalog unavailable'));
      expect(source.error()).toBe(failed());
      expect(source.items()).toEqual([]);
      setFailed(undefined);
      expect(source.hasMore()).toBe(true);
      await source.loadMore();
      expect(nextDatabases).toHaveBeenCalledOnce();
      expect(mocks.query.fetchNextPage).not.toHaveBeenCalled();

      const restored = await source.restoreItems([
        { id: 'd1', itemType: 'document' },
        { id: 'f1', itemType: 'project' },
        { id: 'ledger', itemType: 'database' },
      ]);
      expect(restored).toEqual({ restored: 3, failed: 0 });
      expect(source.items()).toEqual([]);
      // A second tab restores the database after the confirmation opens.
      setTrashed(true);
      expect(
        await source.permanentlyDeleteItems([
          { id: 'ledger', itemType: 'database' },
          { id: 'd1', itemType: 'document' },
        ])
      ).toEqual({ deleted: 0, failed: 2 });
      expect(mocks.permanentlyDeleteEntity).not.toHaveBeenCalled();
      expect(mocks.restoreEntity).toHaveBeenCalledWith({
        type: 'DATABASE',
        id: 'ledger',
      });
      expect(mocks.restoreEntity).toHaveBeenCalledWith({
        type: 'DOCUMENT',
        id: 'd1',
      });
      expect(mocks.restoreEntity).toHaveBeenCalledWith({
        type: 'PROJECT',
        id: 'f1',
      });
      expect(mocks.invalidateDeletedItems).toHaveBeenCalledTimes(1);
      expect(mocks.refreshFolders).toHaveBeenCalledTimes(1);

      const deleted = await source.permanentlyDeleteItems([
        { id: 'c1', itemType: 'chat' },
      ]);
      expect(deleted).toEqual({ deleted: 1, failed: 0 });
      expect(mocks.permanentlyDeleteEntity).toHaveBeenCalledWith({
        type: 'CHAT',
        id: 'c1',
      });

      // Account pending hides items and blocks mutations cleanly.
      setAccount(undefined);
      expect(source.items()).toEqual([]);
      expect(source.isLoading()).toBe(true);
      const blocked = await source.restoreItems([
        { id: 'd1', itemType: 'document' },
      ]);
      expect(blocked).toEqual({ restored: 0, failed: 1 });
      setAccount({ userId: 'u1', session: 1 });

      dispose();
    });
  });
});
