import { ok } from 'neverthrow';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

const postProfilePictures = vi.hoisted(() => vi.fn());
vi.mock('@service-auth/client', () => ({
  authServiceClient: { postProfilePictures },
}));

import {
  getProfilePictureUrl,
  handleUserPictureChanged,
  refreshProfilePicture,
} from './profilePicture';

const picturesFor = (url?: string) => (args: { user_id_list: string[] }) =>
  Promise.resolve(
    ok({ pictures: args.user_id_list.map((id) => ({ id, url })) })
  );

describe('profile picture refresh', () => {
  beforeEach(() => {
    postProfilePictures.mockReset();
  });

  it('does not fetch users that are not cached', async () => {
    await refreshProfilePicture('macro|nobody@example.com');
    expect(postProfilePictures).not.toHaveBeenCalled();
  });

  it('refetches a cached user and updates the url', async () => {
    const id = 'macro|cached@example.com';
    postProfilePictures.mockImplementation(picturesFor('https://x/file/1'));
    expect(await getProfilePictureUrl(id)).toBe('https://x/file/1');

    postProfilePictures.mockImplementation(picturesFor('https://x/file/2'));
    await refreshProfilePicture(id);
    expect(postProfilePictures).toHaveBeenLastCalledWith({
      user_id_list: [id],
    });
    expect(await getProfilePictureUrl(id)).toBe('https://x/file/2');
  });

  it('handles a removed picture', async () => {
    const id = 'macro|removed@example.com';
    postProfilePictures.mockImplementation(picturesFor('https://x/file/1'));
    await getProfilePictureUrl(id);
    postProfilePictures.mockImplementation(picturesFor(undefined));
    await refreshProfilePicture(id);
    expect(await getProfilePictureUrl(id)).toBeUndefined();
  });

  it('loads an uploaded picture through the current workspace after a move', async () => {
    vi.stubEnv('MODE', 'development');
    vi.stubEnv('VITE_SEANCE_OFF', 'email');
    vi.stubEnv('VITE_LOCAL_SERVERS', 'ALL');
    vi.stubEnv('VITE_LOCAL_BACKEND_ORIGIN', 'same-origin');
    vi.stubGlobal('location', new URL('https://workspace.test'));
    vi.resetModules();
    onTestFinished(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.resetModules();
    });
    const profile = await import('./profilePicture');
    const id = 'macro|moved@example.com';
    const path = '/static-file/file/00000000-0000-4000-8000-000000000001';
    postProfilePictures.mockImplementation(
      picturesFor(`http://localhost:8090${path}`)
    );
    const current = `https://workspace.test${path}`;
    expect(await profile.getProfilePictureUrl(id)).toBe(current);
    const [picture] = profile.useProfilePictureUrl(id);
    expect(picture()).toBe(current);

    postProfilePictures.mockImplementation(
      picturesFor('https://example.com/avatar.png')
    );
    await profile.refreshProfilePicture(id);
    expect(picture()).toBe('https://example.com/avatar.png');
  });

  it('ignores malformed payloads', () => {
    for (const bad of [undefined, null, {}, { user_id: 1 }, { user_id: '' }]) {
      handleUserPictureChanged(bad);
    }
    expect(postProfilePictures).not.toHaveBeenCalled();
  });

  it('refreshes the cached user from a valid payload', async () => {
    const id = 'macro|handler@example.com';
    postProfilePictures.mockImplementation(picturesFor('https://x/file/1'));
    await getProfilePictureUrl(id);
    postProfilePictures.mockClear();
    handleUserPictureChanged({ user_id: id });
    await vi.waitFor(() =>
      expect(postProfilePictures).toHaveBeenCalledTimes(1)
    );
  });
});
