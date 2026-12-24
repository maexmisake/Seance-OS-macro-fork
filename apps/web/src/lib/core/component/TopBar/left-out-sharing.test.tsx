import { AnalyticsContextProvider } from '@app/lib/analytics/analytics-context';
import { UserContextProvider } from '@core/context/user';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query';
import { createSignal } from 'solid-js';
import { afterEach, expect, it, vi } from 'vitest';
import { ShareTrigger } from './ShareButton';

// Before the imports above load, because a build's scope never changes.
vi.hoisted(() => vi.stubEnv('VITE_SEANCE_OFF', 'sharing'));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mount = (showCopyLink?: () => boolean) =>
  render(() => (
    <QueryClientProvider client={new QueryClient()}>
      <UserContextProvider>
        <AnalyticsContextProvider>
          <ShareTrigger
            onClick={() => {}}
            id="doc-1"
            blockType="md"
            showCopyLink={showCopyLink?.()}
          />
        </AnalyticsContextProvider>
      </UserContextProvider>
    </QueryClientProvider>
  ));

it('keeps only Copy link when sharing is left out', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  mount();

  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Copy Share Link' }));
  await vi.waitFor(() =>
    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(/\/app\/md\/doc-1$/)
    )
  );
});

it('renders nothing while the title menu holds Copy link', () => {
  const [inHeader, setInHeader] = createSignal(false);
  const { container } = mount(inHeader);

  // A phone header's island hides itself only when it is empty.
  expect(container.innerHTML).toBe('');
  setInHeader(true);
  expect(screen.getByRole('button', { name: 'Copy Share Link' })).toBeTruthy();
});
