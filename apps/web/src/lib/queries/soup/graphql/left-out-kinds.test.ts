import { type EntityData, isOfferedEntity } from '@entity/types/entity';
import { expect, it, vi } from 'vitest';
import { NIL_ENTITY_ID, offeredSoupInput } from './entity-input';

vi.hoisted(() =>
  vi.stubEnv('VITE_SEANCE_OFF', 'agents channels email forms skills')
);

const filters = {
  documentFilter: { literal: { id: 'a-document' } },
  channelFilter: { literal: { channelId: 'a-channel' } },
  // Kinds a list has only by naming them.
  agentSessionFilter: { literal: { id: 'a-session' } },
  formFilter: { literal: { id: 'a-form' } },
};

it('asks a list for no kind this build leaves out', () => {
  expect(offeredSoupInput({ filters, sortMethod: 'UPDATED_AT' })).toEqual({
    filters: {
      documentFilter: filters.documentFilter,
      channelFilter: { literal: { channelId: NIL_ENTITY_ID } },
      channelThreadFilter: { literal: { threadId: NIL_ENTITY_ID } },
      chatFilter: { literal: { chatId: NIL_ENTITY_ID } },
      emailFilter: { tree: { literal: { threadId: NIL_ENTITY_ID } } },
    },
    sortMethod: 'UPDATED_AT',
  });
});

it('sends the touched feed no channel or mail filter, which it refuses', () => {
  const touched = offeredSoupInput({ filters, sortMethod: 'TOUCHED_BY_ME' });
  expect(Object.keys(touched.filters).toSorted()).toEqual([
    'channelThreadFilter',
    'chatFilter',
    'documentFilter',
  ]);
});

it('lists only items of kinds this build has', () => {
  const offered = (entity: object) => isOfferedEntity(entity as EntityData);
  expect(offered({ type: 'document' })).toBe(true);
  expect(offered({ type: 'document', subType: { type: 'task' } })).toBe(true);
  expect(offered({ type: 'document', subType: { type: 'skill' } })).toBe(false);
  expect(offered({ type: 'channel' })).toBe(false);
  expect(offered({ type: 'chat' })).toBe(false);
});
