import {
  createMemoryHistory,
  createMemoryPaneStore,
  createSplitRouter,
} from '@app/lib/split-router';
import { SplitRouterProvider } from '@app/lib/split-router/solid/context';
import { PaneScope } from '@app/lib/split-router/solid/pane-scope';
import {
  appRoutes,
  createTestPolicy,
} from '@app/lib/split-router/tests/fixtures';
import { EditorView } from '@codemirror/view';
import { toast } from '@core/component/Toast/Toast';
import { hasAutomaticReloadHolds } from '@core/util/reloadForNewerBuild';
import {
  currentQueryAccount,
  resetQueryAccountSession,
} from '@queries/auth/account-scope';
import { authKeys } from '@queries/auth/keys';
import { queryClient } from '@queries/client';
import { fireEvent, render, screen } from '@solidjs/testing-library';
import { ImperativeDialogHost } from '@ui';
import { createSignal } from 'solid-js';
import { expect, it, onTestFinished, vi } from 'vitest';
import { CodeMirror } from './CodeMirror';

function openEditor(save: (text: string) => Promise<void>) {
  const [text, setText] = createSignal('original');
  const [readOnly, setReadOnly] = createSignal(false);
  const editor = render(() => (
    <CodeMirror
      text={text()}
      readOnly={readOnly()}
      onTextChange={setText}
      onSave={save}
    />
  ));
  const view = EditorView.findFromDOM(editor.getByRole('textbox'))!;
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: 'draft' },
  });
  return { view, setReadOnly, text, setText, unmount: editor.unmount };
}

function warnsBeforeReload() {
  return !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}

it('keeps a failing save in its pane until it finishes or the user agrees to leave', async () => {
  const router = createSplitRouter({
    routes: appRoutes,
    history: createMemoryHistory('/drive'),
    paneStore: createMemoryPaneStore(),
    policy: createTestPolicy().policy,
  });
  onTestFinished(() => router.dispose());
  const pane = router.panes()[0]!;
  const [text, setText] = createSignal('original');
  const first = Promise.withResolvers<void>();
  let saving = first.promise;
  render(() => (
    <SplitRouterProvider router={router}>
      <ImperativeDialogHost />
      <PaneScope pane={pane}>
        <CodeMirror
          text={text()}
          readOnly={false}
          onTextChange={setText}
          onSave={() => saving}
        />
      </PaneScope>
    </SplitRouterProvider>
  ));
  const view = EditorView.findFromDOM(screen.getByRole('textbox'))!;
  view.dispatch({ changes: { from: 0, insert: 'pending ' } });
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  const leaving = router.navigatePane(pane, '/home');
  first.reject(new Error('offline'));
  fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect((await leaving).status).toBe('cancelled');
  expect(view.state.doc.toString()).toBe('pending original');
  expect(warnsBeforeReload()).toBe(true);

  const slow = Promise.withResolvers<void>();
  saving = slow.promise;
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  view.dispatch({ changes: { from: 0, insert: 'latest ' } });
  const last = Promise.withResolvers<void>();
  saving = last.promise;
  const retry = router.navigatePane(pane, '/home');
  slow.resolve();
  await slow.promise;
  expect(warnsBeforeReload()).toBe(true);
  last.resolve();
  expect((await retry).status).toBe('committed');
  expect(warnsBeforeReload()).toBe(false);
});

it('protects a read-only draft without writing it or holding a closed editor', () => {
  const writes: string[] = [];
  const { view, setReadOnly, unmount } = openEditor(async (text) => {
    writes.push(text);
  });
  setReadOnly(true);
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  window.dispatchEvent(new Event('online'));
  expect(view.state.doc.toString()).toBe('draft');
  expect(warnsBeforeReload()).toBe(true);
  expect(hasAutomaticReloadHolds()).toBe(true);
  unmount();
  expect(writes).toEqual([]);
  expect(warnsBeforeReload()).toBe(false);
  expect(hasAutomaticReloadHolds()).toBe(false);
});

it('keeps the warning after a failed write until the draft can be saved', async () => {
  const first = Promise.withResolvers<void>();
  const writes: string[] = [];
  const { view, setReadOnly } = openEditor((text) => {
    writes.push(text);
    return writes.length === 1 ? first.promise : Promise.resolve();
  });
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  setReadOnly(true);
  first.reject(new Error('write denied'));
  await expect(first.promise).rejects.toThrow('write denied');
  expect(warnsBeforeReload()).toBe(true);
  setReadOnly(false);
  expect(writes).toEqual(['draft']);
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  await Promise.resolve();
  expect(writes).toEqual(['draft', 'draft']);
  expect(warnsBeforeReload()).toBe(false);
});

it('keeps the pending write safe through a stale load and a permission change', async () => {
  const save = Promise.withResolvers<void>();
  const { view, setText, setReadOnly } = openEditor(() => save.promise);
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  setText('original');
  setReadOnly(true);
  expect(hasAutomaticReloadHolds()).toBe(true);
  save.resolve();
  await save.promise;
  expect(hasAutomaticReloadHolds()).toBe(false);
  expect(view.state.doc.toString()).toBe('draft');
});

it('keeps the saved edit in the editor and preview until a new load arrives', async () => {
  const save = Promise.withResolvers<void>();
  const { view, text, setText } = openEditor(() => save.promise);
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  setText('older revision');
  expect(view.state.doc.toString()).toBe('draft');
  save.resolve();
  await save.promise;
  expect(view.state.doc.toString()).toBe('draft');
  expect(text()).toBe('draft');
  expect(hasAutomaticReloadHolds()).toBe(false);
  setText('fresh load');
  expect(view.state.doc.toString()).toBe('fresh load');
});

it('retries the unsaved text when the connection returns without another edit', async () => {
  const first = Promise.withResolvers<void>();
  const writes: string[] = [];
  const { view } = openEditor((text) => {
    writes.push(text);
    return writes.length === 1 ? first.promise : Promise.resolve();
  });
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  first.reject(new Error('offline'));
  await expect(first.promise).rejects.toThrow('offline');
  expect(hasAutomaticReloadHolds()).toBe(true);
  window.dispatchEvent(new Event('online'));
  await Promise.resolve();
  expect(writes).toEqual(['draft', 'draft']);
  expect(hasAutomaticReloadHolds()).toBe(false);
  window.dispatchEvent(new Event('online'));
  expect(writes).toHaveLength(2);
});

it('gives a failed idle save one more chance without a retry loop', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const writes: string[] = [];
  const { view } = openEditor(async (text) => {
    writes.push(text);
    throw new Error('service unavailable');
  });
  // Both normal save timers have fired and the server is still down.
  await vi.advanceTimersByTimeAsync(5_000);
  expect(writes).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(writes).toEqual(['draft', 'draft', 'draft']);
  expect(view.state.doc.toString()).toBe('draft');
  expect(hasAutomaticReloadHolds()).toBe(true);
});

it('ignores a load of the in-flight version after a newer edit', async () => {
  const first = Promise.withResolvers<void>();
  const next = Promise.withResolvers<void>();
  const { view, setText } = openEditor((text) =>
    text === 'draft' ? first.promise : next.promise
  );
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  view.dispatch({ changes: { from: view.state.doc.length, insert: ' two' } });
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  setText('draft');
  first.resolve();
  await first.promise;
  expect(hasAutomaticReloadHolds()).toBe(true);
  next.resolve();
  await next.promise;
  expect(view.state.doc.toString()).toBe('draft two');
  expect(hasAutomaticReloadHolds()).toBe(false);
});

it('never hands the previous account’s draft to a different login on close', () => {
  const key = authKeys.userInfo.queryKey;
  queryClient.setQueryData(key, { id: 'first', authenticated: true });
  onTestFinished(() => {
    queryClient.removeQueries({ queryKey: key });
  });
  const writes: string[] = [];
  const { unmount } = openEditor(async (text) => {
    writes.push(text);
  });
  expect(warnsBeforeReload()).toBe(true);
  queryClient.setQueryData(key, { id: 'second', authenticated: true });
  unmount();
  expect(writes).toEqual([]);
  expect(warnsBeforeReload()).toBe(false);
});

it('keeps a failed final save available until the login ends', async () => {
  queryClient.setQueryData(authKeys.userInfo.queryKey, {
    id: 'viewer',
    authenticated: true,
  });
  onTestFinished(() => {
    queryClient.removeQueries({ queryKey: authKeys.userInfo.queryKey });
  });
  const last = Promise.withResolvers<void>();
  const { unmount } = openEditor(() => last.promise);
  unmount();
  last.reject(new Error('offline'));
  await expect(last.promise).rejects.toThrow('offline');
  expect(warnsBeforeReload()).toBe(true);
  await resetQueryAccountSession();
  expect(warnsBeforeReload()).toBe(false);
});

it('drops a failed final save when a different user signed in during the write', async () => {
  const queryKey = authKeys.userInfo.queryKey;
  const offer = vi.spyOn(toast, 'custom');
  const signIn = (id: string) =>
    queryClient.fetchQuery({
      queryKey,
      queryFn: async () => ({ id, authenticated: true }),
      staleTime: 0,
    });
  onTestFinished(() => {
    offer.mockRestore();
    queryClient.removeQueries({ queryKey });
  });
  await signIn('first');
  expect(currentQueryAccount()?.userId).toBe('first');
  const last = Promise.withResolvers<void>();
  const save = vi.fn((_text: string) => last.promise);
  const { unmount } = openEditor(save);
  unmount();
  expect(save).toHaveBeenCalledWith('draft');
  expect(warnsBeforeReload()).toBe(true);

  await resetQueryAccountSession();
  await signIn('second');
  expect(currentQueryAccount()?.userId).toBe('second');
  last.reject(new Error('offline'));
  await expect(last.promise).rejects.toThrow('offline');
  expect(save).toHaveBeenCalledTimes(1);
  expect(offer).not.toHaveBeenCalled();
  expect(warnsBeforeReload()).toBe(false);
});
