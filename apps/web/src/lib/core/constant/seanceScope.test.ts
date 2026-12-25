import { visibleNavItems } from '@components/app/sidebar-next/nav-items';
import { afterEach, describe, expect, it, vi } from 'vitest';

// What the self-hosted build leaves out, as its Dockerfile names it. Set before
// the sidebar above loads, because a build's scope never changes.
const { selfHostedOff } = await vi.hoisted(async () => {
  const { default: dockerfile } = await import(
    '../../../../../../self-host/images/Dockerfile.web?raw'
  );
  const selfHostedOff = /^ENV VITE_SEANCE_OFF="([^"]*)"/m
    .exec(dockerfile)![1]!
    .replaceAll(/\\\r?\n/g, '');
  vi.stubEnv('VITE_SEANCE_OFF', selfHostedOff);
  return { selfHostedOff };
});

/** The scope of a build with this `VITE_SEANCE_OFF`. */
async function scopeWith(off: string | undefined) {
  vi.resetModules();
  vi.stubEnv('VITE_SEANCE_OFF', off);
  return await import('./seanceScope');
}

afterEach(() => vi.unstubAllEnvs());

describe('hasFeature', () => {
  it('offers everything in a build that names nothing', async () => {
    const scope = await scopeWith(undefined);
    expect(scope.SELF_HOSTED).toBe(false);
    expect(scope.hasFeature('email')).toBe(true);
    expect(scope.hasFeatureFor('email_thread')).toBe(true);
  });

  it('leaves out a named feature under every name its items have', async () => {
    const scope = await scopeWith('email crm');
    expect(scope.SELF_HOSTED).toBe(true);
    expect(scope.hasFeature('email')).toBe(false);
    for (const kind of ['mail', 'email', 'email_thread', 'crm_company'])
      expect(scope.hasFeatureFor(kind)).toBe(false);
    for (const kind of ['channel', 'document', 'task', 'anything-else'])
      expect(scope.hasFeatureFor(kind)).toBe(true);
  });
});

describe('canCreate', () => {
  it('leaves out making design files, which still open when uploaded', async () => {
    const scope = await scopeWith('design-files email');
    for (const kind of ['psd', 'slides', 'email'])
      expect(scope.canCreate(kind)).toBe(false);
    expect(scope.canCreate('canvas')).toBe(true);
    expect(scope.hasFeatureFor('psd')).toBe(true);
  });
});

describe('the self-hosted build', () => {
  it('names only features that exist, so a typo cannot leave one on', async () => {
    const { isSeanceFeature } = await scopeWith(undefined);
    const names = selfHostedOff.split(' ');
    expect(names.filter((name) => !isSeanceFeature(name))).toEqual([]);
  });

  it('keeps the V1 places in the sidebar and nothing else', () => {
    const items = visibleNavItems({
      showForYou: true,
      showCustomers: true,
      showCalls: true,
      showReviews: true,
      showActivity: true,
      showExternal: true,
      showPasswords: true,
      prefs: { hidden: new Set(), order: [] },
    });
    expect(items.map(({ id }) => id)).toEqual([
      'home',
      'notifications',
      'documents',
      'tasks',
      'passwords',
      'activity',
    ]);
  });
});
