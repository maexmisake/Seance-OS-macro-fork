import { afterEach, expect, it, vi } from 'vitest';
import { copyImageToClipboard } from './imageActions';

vi.mock('@core/component/Toast/Toast', () => ({
  toast: { alert: vi.fn(), failure: vi.fn() },
}));

afterEach(() => vi.unstubAllGlobals());

it('copies the link of an image it cannot copy, but never an address in memory', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const gone = () => Promise.reject(new Error('gone'));

  expect(await copyImageToClipboard(gone, 'https://example.com/a.svg')).toBe(
    true
  );
  expect(await copyImageToClipboard(gone, 'blob:http://localhost/1')).toBe(
    false
  );
  expect(writeText.mock.calls).toEqual([['https://example.com/a.svg']]);
});
