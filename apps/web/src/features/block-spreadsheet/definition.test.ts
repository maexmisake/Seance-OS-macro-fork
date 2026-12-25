import { err, ok } from 'neverthrow';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  vi.stubEnv('VITE_SEANCE_OFF', 'excel-editing');
  return {
    location: vi.fn(),
    metadata: vi.fn(),
    context: vi.fn(),
    openOffice: vi.fn(),
    liveRoom: vi.fn(),
  };
});
vi.mock('@core/block', () => ({
  defineBlock: (value: unknown) => value,
  LoadErrors: {},
  loadResult: (result: unknown) => result,
}));
vi.mock('@queries/storage/document-location', () => ({
  fetchDocumentLocation: mocks.location,
  invalidateDocumentLocation: vi.fn(),
}));
vi.mock('@queries/storage/documentLoad/sync-document-context', () => ({
  fetchSyncDocumentOpenContext: mocks.context,
}));
vi.mock('@queries/storage/office-runtime', () => ({
  openOfficeDocument: mocks.openOffice,
}));
vi.mock('@service-storage/client', () => ({
  storageServiceClient: { getDocumentMetadata: mocks.metadata },
}));
vi.mock('@service-sync/source', () => ({
  createSyncServiceSource: mocks.liveRoom,
}));
vi.mock('./components/spreadsheet-block-skeleton', () => ({
  SpreadsheetBlockSkeleton: () => null,
}));
vi.mock('./SpreadsheetBlock', () => ({ default: () => null }));

import { definition } from './definition';

const location = (type: string, fileType: string) =>
  ok({ type, content: { state: 'ready' }, metadata: { fileType } });
const file = (fileType: string) => ({
  documentMetadata: { documentId: 'doc', fileType },
  userAccessLevel: 'owner',
});
const load = () =>
  definition.load({ type: 'sync-service', id: 'doc' }, 'initial');

beforeEach(() => vi.resetAllMocks());

it.each([
  ['xlsx', 'presignedUrl'],
  ['xlsm', 'presignedUrl'],
  // Opened once while `excel-editing` was on.
  ['xlsx', 'syncServiceContent'],
])('shows an uploaded %s file as it is stored', async (fileType, type) => {
  mocks.location.mockResolvedValue(location(type, fileType));
  mocks.metadata.mockResolvedValue(ok(file(fileType)));
  expect((await load())._unsafeUnwrap()).toEqual(file(fileType));
  expect(mocks.openOffice).not.toHaveBeenCalled();
  expect(mocks.liveRoom).not.toHaveBeenCalled();
});

it('leaves an uploaded file alone when its details cannot be read', async () => {
  mocks.location.mockResolvedValue(location('presignedUrl', 'xlsx'));
  mocks.metadata.mockResolvedValue(err([{ code: 'SERVER_ERROR' }]));
  expect((await load()).isErr()).toBe(true);
  expect(mocks.openOffice).not.toHaveBeenCalled();
  expect(mocks.context).not.toHaveBeenCalled();
});

it('opens a spreadsheet made in the app in its live editor', async () => {
  mocks.location.mockResolvedValue(
    location('syncServiceContent', 'spreadsheet')
  );
  mocks.context.mockResolvedValue(ok(file('spreadsheet')));
  mocks.liveRoom.mockReturnValue({ source: 'room', doInitialSync: 'sync' });
  expect((await load())._unsafeUnwrap()).toMatchObject({ syncSource: 'room' });
  expect(mocks.metadata).not.toHaveBeenCalled();
});
