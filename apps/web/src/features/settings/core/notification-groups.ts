import { hasFeature, type SeanceFeature } from '@core/constant/seanceScope';
import { NOTIFICATION_EVENT_GROUPS } from '../../notifications/notification-event-catalog';

/**
 * The feature each group (by id) or single event (by type) comes from. The
 * others belong to what every build has.
 */
const NOTIFICATION_FEATURES: Partial<Record<string, SeanceFeature>> = {
  sharing: 'sharing',
  team: 'teams',
  channels: 'channels',
  crm: 'crm',
  calendar: 'calendar',
  email: 'email',
  ai: 'agents',
  github: 'reviews',
  // Only channel messages send it.
  document_mention: 'channels',
  password_access_requested: 'agents',
  routine_run_finished: 'automations',
};

const isOffered = (key: string) => {
  const feature = NOTIFICATION_FEATURES[key];
  return feature === undefined || hasFeature(feature);
};

/** The notifications this build can send, for Settings and its search. */
export const OFFERED_NOTIFICATION_GROUPS = NOTIFICATION_EVENT_GROUPS.filter(
  (group) => isOffered(group.id)
)
  .map((group) => ({
    ...group,
    events: group.events.filter((event) => isOffered(event.type)),
  }))
  .filter((group) => group.events.length > 0);
