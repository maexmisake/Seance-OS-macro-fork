import { fireEvent, render } from '@solidjs/testing-library';
import type { JSX } from 'solid-js';
import { expect, it, vi } from 'vitest';
import type { SplitPanelContextType } from './split-layout/context';

vi.mock('./SplitHeaderScope', () => ({
  SplitHeaderScope: {
    Root: (props: { children: JSX.Element }) => props.children,
    Toolbar: () => null,
  },
}));

import { PreviewFrame } from './PreviewPanel';

it('takes the keyboard from the first click on, not before', () => {
  let grid!: HTMLDivElement;
  const view = render(() => (
    <>
      <button type="button">List</button>
      <PreviewFrame hideHeader splitPanelContext={{} as SplitPanelContextType}>
        <div ref={grid} tabIndex={0} onPointerDown={() => grid.focus()} />
      </PreviewFrame>
    </>
  ));
  const list = view.getByText('List');

  list.focus();
  grid.focus();
  expect(document.activeElement).toBe(list);

  fireEvent.pointerDown(grid);
  expect(document.activeElement).toBe(grid);
});
