import { createRoutesManifest, decodePane } from '@app/lib/split-router';
import {
  agentsRoute,
  appRoute,
  baseRoute,
  debugRoutes,
  driveRootDocumentRoute,
  driveSplitRoute,
  driveTabRoute,
  emailSplitRoute,
  emailThreadRoute,
  homeCalendarRoute,
  homeChannelRoute,
  homeSplitRoute,
  legacyContentRoute,
  notFoundRoute,
  settingsRoute,
  tasksSplitRoute,
  tasksTimeRoute,
} from '@app/routes/routes';
import { expect, it, vi } from 'vitest';
import { createAppSplitRouterMiddleware } from './app-middleware';

// Before the routes above load, because a build's scope never changes.
vi.hoisted(() =>
  vi.stubEnv(
    'VITE_SEANCE_OFF',
    'agents billing calendar channels email sharing skills teams'
  )
);
vi.mock('@components/app/split-layout/componentRegistry', () => ({
  resolveComponent: vi.fn(() => ({ type: 'mock-component' })),
}));

const routes = createRoutesManifest({
  definitions: [
    baseRoute,
    {
      ...appRoute,
      children: [
        { ...homeSplitRoute, children: [homeCalendarRoute, homeChannelRoute] },
        { ...emailSplitRoute, children: [emailThreadRoute] },
        {
          ...driveSplitRoute,
          children: [driveRootDocumentRoute, driveTabRoute],
        },
        { ...tasksSplitRoute, children: [tasksTimeRoute] },
        agentsRoute,
        settingsRoute,
        ...debugRoutes.map(({ route }) => route),
        legacyContentRoute,
        notFoundRoute,
      ],
    },
  ],
  defaultRoute: () => ({ matches: [{ id: baseRoute.id, params: {} }] }),
});

/** Where opening `path` leads on a phone, which adds no redirects of its own. */
async function destination(path: string) {
  const route = decodePane(routes, path.slice(1).split('/'));
  if (!route) throw new Error(`No route for ${path}`);
  for (const handler of createAppSplitRouterMiddleware({
    isTouchDevice: () => true,
  })) {
    const result = await handler({
      routes,
      from: undefined,
      to: { id: 'entry', location: { route } },
      path,
      cause: 'initial',
      signal: new AbortController().signal,
      redirect: (to) => ({ type: 'redirect', to }),
      cancel: () => ({ type: 'cancel' }),
    });
    if (result?.type === 'redirect') return result.to;
  }
  return path;
}

it.each([
  '/mail',
  '/mail/thread-1',
  '/agents/session-1',
  '/home/calendar/week',
  '/home/channel/channel-1',
  '/drive/skill/document-1',
  '/drive/shared',
  '/tasks/time/team',
  '/channel/channel-1',
  '/component/email-compose',
  '/component/ui',
  '/debug/icon-gallery',
])('opens Home for %s, whose feature is left out', async (path) => {
  expect(await destination(path)).toBe('/home');
});

it('opens Account for a settings page that is left out', async () => {
  expect(await destination('/settings/billing')).toBe('/settings/account');
});

it.each([
  '/home',
  '/drive/md/document-1',
  '/drive/recent',
  '/settings/tags',
  '/task/task-1',
  '/tasks/time/week',
])('leaves %s alone', async (path) => {
  expect(await destination(path)).toBe(path);
});
