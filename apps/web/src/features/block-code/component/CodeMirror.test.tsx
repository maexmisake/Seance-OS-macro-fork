import { EditorView } from '@codemirror/view';
import { hasAutomaticReloadHolds } from '@core/util/reloadForNewerBuild';
import { render } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { expect, it } from 'vitest';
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
  return { view, setReadOnly, setText };
}

it('holds an unsaved draft only while it is editable', () => {
  const { view, setReadOnly } = openEditor(async () => {});
  expect(hasAutomaticReloadHolds()).toBe(true);
  setReadOnly(true);
  expect(hasAutomaticReloadHolds()).toBe(false);
  expect(view.state.doc.toString()).toBe('draft');
  setReadOnly(false);
  expect(hasAutomaticReloadHolds()).toBe(true);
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

it('applies the latest distinct load once the write has finished', async () => {
  const save = Promise.withResolvers<void>();
  const { view, setText } = openEditor(() => save.promise);
  view.contentDOM.dispatchEvent(new FocusEvent('blur'));
  setText('first load');
  setText('latest load');
  expect(view.state.doc.toString()).toBe('draft');
  save.resolve();
  await save.promise;
  expect(view.state.doc.toString()).toBe('latest load');
  expect(hasAutomaticReloadHolds()).toBe(false);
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
