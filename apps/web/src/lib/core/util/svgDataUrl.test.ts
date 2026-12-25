/**
 * @vitest-environment jsdom
 */
import { renderHook } from '@solidjs/testing-library';
import { expect, it, vi } from 'vitest';

const fetchFile = vi.hoisted(() => vi.fn());
vi.mock('@core/util/platformFetch', () => ({ platformFetch: fetchFile }));

import { createSafeImageSrc } from './svgDataUrl';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// The browser looks at the picture itself, so the address may call it a PNG.
const AVIF = [0, 0, 0, 0x1c, ...new TextEncoder().encode('ftypavif')];

it.each([
  ['an SVG without a type', '', '<svg/>', 'svg+xml'],
  [
    'an SVG called text',
    'text/xml',
    '\n<?xml version="1.0"?><svg/>',
    'svg+xml',
  ],
  ['a PNG without a type', '', new Uint8Array(PNG), 'png'],
  ['a PNG called a page', 'text/html', new Uint8Array(PNG), 'png'],
  ['an AVIF without a type', '', new Uint8Array(AVIF), 'png'],
])('shows %s from an address without rights', async (_, type, bytes, kind) => {
  fetchFile.mockResolvedValue({
    headers: new Headers(type ? { 'content-type': type } : {}),
    blob: async () => new Blob([bytes]),
  });
  const { result: src } = renderHook(() =>
    createSafeImageSrc(() => 'blob:http://localhost/1')
  );
  expect(src()).toBe('');
  const text =
    typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes);
  await vi.waitFor(() =>
    expect(src()).toBe(`data:image/${kind};base64,${btoa(text)}`)
  );
});
