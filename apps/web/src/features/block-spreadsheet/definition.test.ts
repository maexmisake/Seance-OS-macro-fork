import { err, ok } from 'neverthrow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  file: vi.fn(),
  sync: vi.fn(),
  location: vi.fn(),
  openOffice: vi.fn(),
}));
vi.mock('@core/block', () => ({
  defineBlock: (value: unknown) => value,
  LoadErrors: {},
}));
vi.mock('@queries/storage/documentLoad/sync-document-context', () => ({
  fetchFileDocumentOpenContext: state.file,
  fetchSyncDocumentOpenContext: state.sync,
}));
vi.mock('@queries/storage/document-location', () => ({
  fetchDocumentLocation: state.location,
  invalidateDocumentLocation: vi.fn(),
}));
vi.mock('@queries/storage/office-runtime', () => ({
  openOfficeDocument: state.openOffice,
}));
vi.mock('@service-sync/source', () => ({
  createSyncServiceSource: () => ({ source: 'live', doInitialSync: true }),
}));
vi.mock('./SpreadsheetBlock', () => ({ default: () => null }));
vi.mock('./components/spreadsheet-block-skeleton', () => ({
  SpreadsheetBlockSkeleton: () => null,
}));

const context = ok({
  documentMetadata: { documentId: 'sheet' },
  userAccessLevel: 'edit',
  token: 'token',
});
const notInSyncService = err([{ code: 'INVALID', message: '' }]);

async function load() {
  const { definition } = await import('./definition');
  return definition.load({ type: 'sync-service', id: 'sheet' }, 'navigate');
}

describe('spreadsheet block loading', () => {
  beforeEach(() => {
    for (const mock of Object.values(state)) mock.mockReset();
    state.file.mockResolvedValue(context);
    state.sync.mockResolvedValue(notInSyncService);
    state.openOffice.mockResolvedValue({ outcome: 'already_synced' });
  });

  it('opens an uploaded workbook, whose location names its stored file for good', async () => {
    state.location.mockResolvedValue(
      ok({ type: 'presignedUrl', content: { state: 'ready' } })
    );
    const loaded = await load();
    expect(loaded.isOk() && loaded.value).toMatchObject({ syncSource: 'live' });
    expect(state.openOffice).toHaveBeenCalledTimes(1);
  });

  it('opens an uploaded workbook whose location was unavailable at first', async () => {
    state.location.mockResolvedValue(err([{ code: 'SERVER_ERROR' }]));
    const loaded = await load();
    expect(loaded.isOk() && loaded.value).toMatchObject({ syncSource: 'live' });
    expect(state.openOffice).toHaveBeenCalledTimes(1);
  });

  it('opens a spreadsheet made here without asking the office service', async () => {
    state.location.mockResolvedValue(
      ok({ type: 'syncServiceContent', content: { state: 'ready' } })
    );
    state.sync.mockResolvedValue(context);
    expect((await load()).isOk()).toBe(true);
    expect(state.openOffice).not.toHaveBeenCalled();
    expect(state.file).not.toHaveBeenCalled();
  });
});
