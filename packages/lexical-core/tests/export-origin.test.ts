import { afterEach, expect, it, vi } from 'vitest';
import { exportOrigin } from '../transformers/mentions';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['http://localhost:8090/app/home', 'http://localhost:8090'],
  ['http://localhost/app/home', 'http://localhost'],
  ['http://192.168.1.5:8090/app/home', 'http://192.168.1.5:8090'],
  ['https://www.macro.com/app/home', 'https://macro.com'],
  ['http://localhost:3000/app/home', 'https://dev.macro.com'],
  ['tauri://localhost/app/home', 'https://dev.macro.com'],
])('text exported at %s links to %s', (address, origin) => {
  vi.stubGlobal('window', { location: new URL(address) });
  expect(exportOrigin()).toBe(origin);
});
