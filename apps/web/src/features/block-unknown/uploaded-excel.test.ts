import { expect, it, vi } from 'vitest';

vi.hoisted(() => vi.stubEnv('VITE_SEANCE_OFF', 'excel-editing'));

import { fileTypeToBlockName } from '@core/constant/allBlocks';
import { isUploadedWorkbook } from '../block-spreadsheet/core/uploaded-workbook';

it.each(['xlsx', 'xlsm'])('shows %s files as uploaded workbooks', (type) => {
  expect(fileTypeToBlockName(type)).toBe('unknown');
  expect(fileTypeToBlockName(type, true)).toBe('spreadsheet');
  expect(isUploadedWorkbook(type)).toBe(true);
});

it('keeps spreadsheets made in the app in their own editor', () => {
  expect(fileTypeToBlockName('spreadsheet')).toBe('spreadsheet');
  expect(isUploadedWorkbook('spreadsheet')).toBe(false);
});
