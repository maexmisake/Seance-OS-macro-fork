import { fireEvent, render } from '@solidjs/testing-library';
import type { JSX } from 'solid-js';
import { Portal } from 'solid-js/web';
import { expect, it, vi } from 'vitest';
import type { SplitPanelContextType } from './split-layout/context';

vi.mock('./SplitHeaderScope', () => ({
  SplitHeaderScope: {
    Root: (props: { children: JSX.Element }) => props.children,
    Toolbar: () => null,
  },
}));

import { PreviewFrame } from './PreviewPanel';

function mount(content: () => JSX.Element) {
  const view = render(() => (
    <>
      <button type="button">List</button>
      <PreviewFrame hideHeader splitPanelContext={{} as SplitPanelContextType}>
        {content()}
      </PreviewFrame>
    </>
  ));
  const list = view.getByText('List');
  list.focus();
  return list;
}

it('takes the keyboard from the first click on, not before', () => {
  let grid!: HTMLDivElement;
  const list = mount(() => (
    <div ref={grid} tabIndex={0} onPointerDown={() => grid.focus()} />
  ));

  grid.focus();
  expect(document.activeElement).toBe(list);

  fireEvent.pointerDown(grid);
  expect(document.activeElement).toBe(grid);
});

it('counts a click in a dialog it opened, which is drawn elsewhere', () => {
  let field!: HTMLInputElement;
  const list = mount(() => (
    <Portal>
      <input ref={field} />
    </Portal>
  ));

  field.focus();
  expect(document.activeElement).toBe(list);

  fireEvent.pointerDown(field);
  field.focus();
  expect(document.activeElement).toBe(field);
});
