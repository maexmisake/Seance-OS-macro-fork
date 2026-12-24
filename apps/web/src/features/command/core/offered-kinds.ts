import { hasFeatureFor } from '@core/constant/seanceScope';
import type { Bucket } from '@core/context/quickAccess';
import type { CategoryFilter } from '../types';

/** Kinds the command menu has its own name for. Picking a person opens their
 * direct messages, so people go with channels. */
const KIND_NAMES: Partial<Record<CategoryFilter | Bucket, string>> = {
  chats: 'chat',
  dm: 'channel',
  dms: 'channel',
  people: 'channel',
  person: 'channel',
};

/** Whether this build has the items a category or a bucket of rows lists. */
export const isKindOffered = (kind: CategoryFilter | Bucket): boolean =>
  hasFeatureFor(KIND_NAMES[kind] ?? kind);
