/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@solidjs/testing-library';
import { COMMAND_PRIORITY_LOW, createEditor } from 'lexical';
import type { ParentProps } from 'solid-js';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => vi.stubEnv('VITE_SEANCE_OFF', 'sharing'));

import { INSERT_TAG_MENTION_COMMAND } from '../../plugins/tags';
import { createMenuOperations } from '../../shared/inlineMenu';
import { TagsMenu } from './TagsMenu';

vi.mock('@queries/properties/tags', () => ({
  useTagsQuery: () => ({ data: [], isPending: false }),
  useEnsureTagSetMutation: () => ({
    isPending: false,
    mutateAsync: async ({ scope }: { scope: string }) => ({
      definition: { id: `${scope}-tags` },
      options: [],
    }),
  }),
}));
vi.mock('@queries/properties/options', () => ({
  useAddPropertyOptionMutation: () => ({
    isPending: false,
    mutateAsync: async (added: { propertyDefinitionId: string }) => ({
      id: 'new-tag',
      property_definition_id: added.propertyDefinitionId,
    }),
  }),
}));
vi.mock('@queries/team/teams', () => ({
  useCurrentTeamQuery: () => ({ isPending: true }),
}));
vi.mock('@queries/auth/account-scope', () => ({
  queryAccountSession: () => 1,
}));
vi.mock('../../directive/floatWithSelection', () => ({
  floatWithSelection: vi.fn(),
}));
vi.mock('@core/component/ScopedPortal', () => ({
  ScopedPortal: (props: ParentProps) => props.children,
}));

it('makes a personal tag without asking whom to share it with', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const editor = createEditor();
  const inserted = vi.fn((_tag: unknown) => true);
  editor.registerCommand(
    INSERT_TAG_MENTION_COMMAND,
    inserted,
    COMMAND_PRIORITY_LOW
  );
  const menu = createMenuOperations();
  render(() => <TagsMenu editor={editor} menu={menu} />);
  menu.openMenu();
  menu.setSearchTerm('Later');

  fireEvent.click(screen.getByText('Create tag "Later"'));
  fireEvent.click(screen.getAllByRole('button')[0]);

  await vi.waitFor(() => expect(inserted).toHaveBeenCalledOnce());
  expect(inserted.mock.calls[0][0]).toMatchObject({
    propertyDefinitionId: 'user-tags',
    scope: 'user',
    name: 'Later',
  });
  expect(menu.isOpen()).toBe(false);
});
