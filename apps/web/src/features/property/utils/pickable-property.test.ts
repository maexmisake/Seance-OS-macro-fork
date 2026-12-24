import { EntityType } from '@service-properties/generated/schemas/entityType';
import { expect, it, vi } from 'vitest';

vi.hoisted(() =>
  vi.stubEnv('VITE_SEANCE_OFF', 'agents calendar calls channels crm email')
);

import { SYSTEM_PROPERTY_IDS } from '../identifiers';
import { getPropertyDataTypeDropdownOptions } from './display';
import { isEntityTypeOffered, isPropertyOffered } from './pickable-property';

it('offers links only to items of the features this build has', () => {
  expect(Object.values(EntityType).filter(isEntityTypeOffered)).toEqual([
    'DATABASE_ROW',
    'DOCUMENT',
    'INITIATIVE',
    'PROJECT',
    'TASK',
    'USER',
  ]);
  expect(
    getPropertyDataTypeDropdownOptions()
      .map(({ value }) => value)
      .filter((value) => value.startsWith('entity'))
  ).toEqual([
    'entity:USER',
    'entity:DOCUMENT',
    'entity:PROJECT',
    'entity:TASK',
    'entity:DATABASE_ROW',
    'entity',
  ]);
});

it('offers no mail field without mail', () => {
  const { SENDER, RECIPIENTS, SUBJECT, STATUS } = SYSTEM_PROPERTY_IDS;
  expect(
    [SENDER, RECIPIENTS, SUBJECT, STATUS].filter((id) =>
      isPropertyOffered({ id })
    )
  ).toEqual([STATUS]);
});
