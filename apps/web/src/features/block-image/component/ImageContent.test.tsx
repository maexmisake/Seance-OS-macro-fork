import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ImageContent } from './ImageContent';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:picture');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

it('shows an SVG file, which can hold a script, from an address without rights', async () => {
  const text = '<svg xmlns="http://www.w3.org/2000/svg"><text>é</text></svg>';
  const svg = new File([text], 'a.svg', { type: 'image/svg+xml' });
  const png = new File(['png'], 'a.png', { type: 'image/png' });
  const [file, setFile] = createSignal(svg);
  render(() => <ImageContent file={file()} alt="picture" />);

  const address = () => screen.getByAltText<HTMLImageElement>('picture').src;
  await waitFor(() => expect(address()).toMatch(/^data:image\/svg\+xml/));
  const [type, data] = address().split(',');
  expect(type).toBe('data:image/svg+xml;base64');
  expect(Buffer.from(data, 'base64').toString()).toBe(text);

  // Another kind holds none, and its address stays short however large it is.
  setFile(png);
  expect(address()).toBe('blob:picture');
  expect(URL.createObjectURL).toHaveBeenCalledExactlyOnceWith(png);
});
