/**
 * Which of Macro's features this build offers.
 *
 * Seance keeps the code of every feature and leaves some out of the app
 * (SEANCE.md, "V1 scope"). `VITE_SEANCE_OFF` names those, separated by spaces;
 * self-host/images/Dockerfile.web sets it. A build without it has everything,
 * so Macro's own tests and dev setup see no difference.
 *
 * Ask before showing, opening or creating any part of a feature. The answer
 * never changes while the app runs, so it needs no signal and no loading state.
 */
const FEATURES = [
  'account-managers',
  // AI chats, agents, Ask AI and AI writing help.
  'agents',
  'api-keys',
  'auto-tagging',
  // Routines.
  'automations',
  // Plans, prices, payments and every "upgrade" prompt.
  'billing',
  'bots',
  'calendar',
  'calls',
  // Channels and direct messages.
  'channels',
  // Other people's cursors, and who is looking. Not document sync, which
  // stores every document and is always on.
  'collaboration',
  // Customers: companies, contacts and pipelines.
  'crm',
  // Making slides, Photoshop, Figma and Illustrator files. Uploaded ones open.
  'design-files',
  'downloads',
  'email',
  // Editing an uploaded Excel file itself. Without it the file opens read-only
  // and is edited as a copy, a normal spreadsheet.
  'excel-editing',
  // Uploading a whole folder. Files always upload, several at once too.
  'folder-upload',
  'forms',
  // Connected apps, imports from them, and webhooks that add rows to a database.
  'integrations',
  'machines',
  'mcp-server',
  // What the AI remembers about a person.
  'memory',
  // GitHub pull requests.
  'reviews',
  // Booking links.
  'scheduling',
  // Sharing with people, channels or the public. Copying a link stays.
  'sharing',
  'skills',
  // Team settings, members and invitations. The team itself stays: the
  // password vault belongs to one.
  'teams',
  'usage',
  'whatsapp',
] as const;

export type SeanceFeature = (typeof FEATURES)[number];

export const isSeanceFeature = (name: string): name is SeanceFeature =>
  (FEATURES as readonly string[]).includes(name);

/** Whether this build is somebody's own Seance rather than Macro's service. */
export const SELF_HOSTED = import.meta.env.VITE_SEANCE_OFF !== undefined;

const off: ReadonlySet<string> = new Set(
  (import.meta.env.VITE_SEANCE_OFF ?? '').split(' ')
);

export const hasFeature = (feature: SeanceFeature): boolean =>
  !off.has(feature);

/**
 * The feature behind each kind of item, view or link, under every name the app
 * has for it: block types, entity types, view ids and pane route ids.
 */
const KIND_FEATURES: Partial<Record<string, SeanceFeature>> = {
  'account-manager': 'account-managers',

  agent: 'agents',
  'agent-chats': 'agents',
  'agent-dms': 'agents',
  'agent-screen': 'agents',
  agent_session: 'agents',
  'agent-session-compose': 'agents',
  'agent-signup': 'agents',
  agents: 'agents',
  'agents-archive': 'agents',
  chat: 'agents',
  coders: 'agents',
  'for-you': 'agents',
  harness: 'agents',

  automation: 'automations',
  routine: 'automations',
  'routine-compose': 'automations',
  'routine-create': 'automations',
  'routine-detail': 'automations',
  routines: 'automations',
  scheduled_action: 'automations',

  // Links that invite somebody to Macro and credit the sender.
  'internal-invite-links': 'billing',
  invite: 'billing',

  calendar: 'calendar',
  calendar_event: 'calendar',
  'calendar-event-compose': 'calendar',
  'calendar-search': 'calendar',
  'calendar-settings': 'calendar',
  'home-calendar': 'calendar',
  'notifications-calendar': 'calendar',

  call: 'calls',
  'call-detail': 'calls',
  calls: 'calls',
  'drive-call': 'calls',
  meet: 'calls',

  channel: 'channels',
  'channel-compose': 'channels',
  'channel-invite': 'channels',
  channel_message: 'channels',
  channel_thread: 'channels',
  channels: 'channels',
  dm: 'channels',
  'home-channel': 'channels',

  companies: 'crm',
  company: 'crm',
  contact: 'crm',
  crm_company: 'crm',
  crm_contact: 'crm',
  crm_pipeline: 'crm',
  pipeline: 'crm',

  email: 'email',
  'email-compose': 'email',
  'email-signup-callback': 'email',
  email_thread: 'email',
  'inbox-link-callback': 'email',
  mail: 'email',

  form: 'forms',
  'form-respond': 'forms',

  'connector-callback': 'integrations',
  'github-connect': 'integrations',
  'import-linear': 'integrations',

  // GitHub pull requests and issues are the entities from elsewhere.
  foreign: 'reviews',
  foreign_entity: 'reviews',
  pr: 'reviews',
  'pr-detail': 'reviews',
  reviews: 'reviews',

  'booking-links': 'scheduling',
  'booking-receipt': 'scheduling',
  'public-booking': 'scheduling',

  skill: 'skills',
  'skill-compose': 'skills',

  external: 'whatsapp',
  external_chat: 'whatsapp',
};

/** Whether this build offers the feature that items or views of `kind` belong to. */
export const hasFeatureFor = (kind: string): boolean => {
  const feature = KIND_FEATURES[kind];
  return feature === undefined || hasFeature(feature);
};

const DESIGN_KINDS: ReadonlySet<string> = new Set([
  'ai',
  'fig',
  'pptx',
  'psd',
  'slides',
]);

/** Whether this build offers making new items of `kind`. */
export const canCreate = (kind: string): boolean =>
  hasFeatureFor(kind) &&
  (hasFeature('design-files') || !DESIGN_KINDS.has(kind));
