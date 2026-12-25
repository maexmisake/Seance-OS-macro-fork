import { hasFeature, type SeanceFeature } from '@core/constant/seanceScope';
import type { MentionBucketId } from '../MentionsMenuController';

/** The feature behind each source, or null for one every build has. */
const SOURCE_FEATURES: Record<MentionBucketId, SeanceFeature | null> = {
  all: null,
  openTabs: null,
  users: null,
  documents: null,
  databaseRows: null,
  dates: null,
  agentSessions: 'agents',
  bookingLinks: 'scheduling',
  calendarEvents: 'calendar',
  channels: 'channels',
  crm: 'crm',
  emails: 'email',
  externalChats: 'whatsapp',
  pipelines: 'crm',
  routines: 'automations',
};

const isOffered = (source: MentionBucketId) => {
  const feature = SOURCE_FEATURES[source];
  return feature === null || hasFeature(feature);
};

// A menu lists database rows only when its `sources` name them.
const DEFAULT_SOURCES = (
  Object.keys(SOURCE_FEATURES) as MentionBucketId[]
).filter((source) => source !== 'databaseRows');

/**
 * A menu's `sources` without those this build leaves out. They come back as
 * they are, unset included, when it leaves none of them out.
 */
export function offeredSources(
  sources: MentionBucketId[] | undefined
): MentionBucketId[] | undefined {
  const listed = sources ?? DEFAULT_SOURCES;
  return listed.every(isOffered) ? sources : listed.filter(isOffered);
}
