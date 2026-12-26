import { hasFeatureFor } from '@core/constant/seanceScope';
import type { DatabaseEntity } from '@entity';
import {
  currentQueryAccount,
  isCurrentQueryAccount,
  type QueryAccount,
} from '@queries/auth/account-scope';
import { useQueryAccount } from '@queries/auth/use-query-account';
import type { SoupItemsQuery } from '@queries/soup/items';
import {
  invalidateDeletedItems,
  useDeletedItemsInfiniteQuery,
} from '@queries/storage/deleted';
import {
  permanentlyDeleteEntity,
  restoreEntity,
} from '@queries/storage/entity-mutations';
import { refreshActiveGraphqlFoldersQueries } from '@queries/storage/graphql-folders';
import type { Item } from '@service-storage/generated/schemas/item';
import { type Accessor, createMemo } from 'solid-js';
import { match } from 'ts-pattern';
import type { DriveTrashItem, DriveTrashItemType } from '../core/drive-trash';

const GRAPHQL_TRASH_ENTITY_TYPE = {
  database: 'DATABASE',
  document: 'DOCUMENT',
  project: 'PROJECT',
  chat: 'CHAT',
} as const;

export function toDriveTrashItem(
  item: Item | DatabaseEntity
): DriveTrashItem | undefined {
  return match(item)
    .with({ type: 'database' }, (db) => ({
      id: db.id,
      itemType: 'database' as const,
      name: db.name,
      deletedAt: db.deletedAt ?? null,
      updatedAt:
        db.updatedAt instanceof Date
          ? db.updatedAt.toISOString()
          : (db.updatedAt ?? null),
      // Deleting a folder unfiles its databases. They restore separately.
      parentFolderId: null,
      ownerId: db.ownerId,
    }))
    .with({ type: 'document' }, (doc) => ({
      id: doc.id,
      itemType: 'document' as const,
      name: doc.name,
      fileType: doc.fileType ?? undefined,
      subType: doc.subType?.type,
      deletedAt: doc.deletedAt ?? null,
      updatedAt: doc.updatedAt ?? null,
      parentFolderId: doc.projectId ?? null,
      ownerId: doc.owner,
    }))
    .with({ type: 'project' }, (project) => ({
      id: project.id,
      itemType: 'project' as const,
      name: project.name,
      deletedAt: project.deletedAt ?? null,
      updatedAt: project.updatedAt ?? null,
      parentFolderId: project.parentId ?? null,
      ownerId: project.userId,
    }))
    .with({ type: 'chat' }, (chat) => ({
      id: chat.id,
      itemType: 'chat' as const,
      name: chat.name,
      deletedAt: chat.deletedAt ?? null,
      updatedAt: chat.updatedAt ?? null,
      parentFolderId: chat.projectId ?? null,
      ownerId: chat.userId,
    }))
    .exhaustive(() => undefined);
}

export type DriveTrashSource = {
  items: Accessor<DriveTrashItem[]>;
  isLoading: Accessor<boolean>;
  isFetching: Accessor<boolean>;
  isLoadingMore: Accessor<boolean>;
  hasMore: Accessor<boolean>;
  error: Accessor<unknown>;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  restoreItems: (
    items: readonly { id: string; itemType: DriveTrashItemType }[],
    expectedAccount?: QueryAccount
  ) => Promise<{ restored: number; failed: number }>;
  permanentlyDeleteItems: (
    items: readonly { id: string; itemType: DriveTrashItemType }[],
    expectedAccount?: QueryAccount
  ) => Promise<{ deleted: number; failed: number }>;
};

export function createDriveTrashSource(
  enabled: Accessor<boolean>,
  databases: Pick<
    SoupItemsQuery,
    | 'data'
    | 'error'
    | 'isPending'
    | 'isPlaceholderData'
    | 'isFetching'
    | 'isFetchingNextPage'
    | 'hasNextPage'
    | 'fetchNextPage'
    | 'refresh'
  >
): DriveTrashSource {
  const account = useQueryAccount();
  const query = useDeletedItemsInfiniteQuery(enabled);

  const items = createMemo(() => {
    const owner = account()?.userId;
    if (!owner || !enabled()) return [];
    const seen = new Set<string>();
    const rows: DriveTrashItem[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const raw of page.items) {
        const mapped = toDriveTrashItem(raw);
        if (!mapped || !hasFeatureFor(mapped.subType ?? mapped.itemType))
          continue;
        const key = `${mapped.itemType}:${mapped.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push(mapped);
      }
    }
    if (databases.isPending || databases.isPlaceholderData) return rows;
    for (const db of databases.data?.entities ?? []) {
      if (db.type !== 'database' || db.ownerId !== owner || !db.deletedAt)
        continue;
      const mapped = toDriveTrashItem(db);
      if (mapped) rows.push(mapped);
    }
    return rows.sort(
      (a, b) => Date.parse(b.deletedAt ?? '') - Date.parse(a.deletedAt ?? '')
    );
  });

  const refreshAfterMutation = async (hasFolders: boolean) => {
    await Promise.allSettled([
      invalidateDeletedItems(),
      hasFolders ? refreshActiveGraphqlFoldersQueries() : Promise.resolve(),
    ]);
  };

  return {
    items,
    isLoading: () =>
      (!account() || query.isPending || databases.isPending) && !items().length,
    isFetching: () => query.isFetching || databases.isFetching,
    isLoadingMore: () =>
      query.isFetchingNextPage || databases.isFetchingNextPage,
    hasMore: () =>
      Boolean(account() && (query.hasNextPage || databases.hasNextPage)),
    error: () =>
      account() ? (query.error ?? databases.error ?? undefined) : undefined,
    loadMore: async () => {
      if (!account() || !enabled()) return;
      await Promise.all([
        query.hasNextPage && !query.isFetchingNextPage && query.fetchNextPage(),
        databases.hasNextPage &&
          !databases.isFetchingNextPage &&
          databases.fetchNextPage(),
      ]);
    },
    refresh: async () => {
      if (!account()) return;
      await Promise.all([query.refetch(), databases.refresh()]);
    },
    restoreItems: async (targets, expectedAccount) => {
      const captured = expectedAccount ?? currentQueryAccount();
      if (!captured || !isCurrentQueryAccount(captured)) {
        return { restored: 0, failed: targets.length };
      }
      const outcomes = await Promise.allSettled(
        targets.map((target) =>
          restoreEntity({
            type: GRAPHQL_TRASH_ENTITY_TYPE[target.itemType],
            id: target.id,
          })
        )
      );
      const restored = outcomes.filter((o) => o.status === 'fulfilled').length;
      const failed = outcomes.length - restored;
      if (restored > 0 && isCurrentQueryAccount(captured)) {
        await refreshAfterMutation(
          targets.some((target) => target.itemType === 'project')
        );
      }
      return { restored, failed };
    },
    permanentlyDeleteItems: async (targets, expectedAccount) => {
      const captured = expectedAccount ?? currentQueryAccount();
      if (!captured || !isCurrentQueryAccount(captured)) {
        return { deleted: 0, failed: targets.length };
      }
      const outcomes = await Promise.allSettled(
        targets.map((target) =>
          permanentlyDeleteEntity({
            type: GRAPHQL_TRASH_ENTITY_TYPE[target.itemType],
            id: target.id,
          })
        )
      );
      const deleted = outcomes.filter((o) => o.status === 'fulfilled').length;
      const failed = outcomes.length - deleted;
      if (deleted > 0 && isCurrentQueryAccount(captured)) {
        await refreshAfterMutation(
          targets.some((target) => target.itemType === 'project')
        );
      }
      return { deleted, failed };
    },
  };
}
