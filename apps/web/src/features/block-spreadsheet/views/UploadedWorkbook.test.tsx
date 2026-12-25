import { documentMetadataQueryOptions } from '@queries/storage/document-metadata';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@solidjs/testing-library';
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query';
import { LoroDoc } from 'loro-crdt';
import { type JSX, Suspense } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readSpreadsheetWorkbook } from '../core/workbook-document';
import type { SpreadsheetStore } from '../primitives/create-spreadsheet-store';

vi.mock('../spreadsheet-mentions', () => ({ spreadsheetMentions: undefined }));
const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  create: vi.fn(),
  save: vi.fn(),
  replace: vi.fn(),
  failure: vi.fn(),
  download: vi.fn(),
  downloadStored: vi.fn(),
  owned: vi.fn(),
  fileType: 'xlsx',
  exported: Promise.resolve(),
}));
vi.mock('@core/block', () => ({ useBlockId: () => 'original-upload' }));
// Like the real signal, it has a getter only while the view is being set up or
// drawn: a click handler belongs to no block.
vi.mock('@core/signal/load', async () => {
  const { getOwner } = await import('solid-js');
  const metadata = () => ({
    documentId: 'original-upload',
    documentVersionId: 7,
    fileType: mocks.fileType,
    projectId: 'folder',
  });
  return {
    blockMetadataSignal: {
      get get() {
        return getOwner() ? metadata : undefined;
      },
    },
  };
});
vi.mock('@core/util/createFileDownload', () => ({
  startFileDownload: mocks.downloadStored,
}));
vi.mock('@queries/storage/document-download', () => ({
  storedDocumentDownloadSource: (id: string) => ({ id }),
}));
vi.mock('@core/signal/permissions', () => ({
  useIsDocumentOwner: () => mocks.owned,
}));
vi.mock('@core/util/currentBlockDocumentName', () => ({
  useBlockDocumentName: () => () => 'Imported budget',
}));
vi.mock('@components/app/split-layout/layoutUtils', () => ({
  useSplitPanelOrThrow: () => ({ handle: { replace: mocks.replace } }),
}));
vi.mock('@core/component/Toast/Toast', () => ({
  toast: { failure: mocks.failure },
}));
vi.mock('@filesystem/download', () => ({ downloadFile: mocks.download }));
vi.mock('../queries/create-spreadsheet', () => ({
  createSpreadsheetDocument: mocks.create,
}));
vi.mock('../queries/save-spreadsheet-draft', () => ({
  saveSpreadsheetDraft: mocks.save,
}));
vi.mock('../primitives/workbook-file-client', () => ({
  importWorkbookFile: vi.fn(),
}));
vi.mock('../queries/uploaded-workbook', () => ({
  uploadedWorkbookQuery: () => ({
    queryKey: ['uploaded-workbook-test'],
    queryFn: mocks.load,
    retry: false,
  }),
}));
vi.mock('@ui', () => ({
  Button: (props: JSX.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type="button" disabled={props.disabled} onClick={props.onClick}>
      {props.children}
    </button>
  ),
}));
vi.mock('./SpreadsheetEditor', () => ({
  SpreadsheetEditor: (props: {
    store: SpreadsheetStore;
    onExportOffice: () => Promise<void>;
    onExportXlsx: (bytes: Uint8Array) => void;
  }) => (
    <div>
      <span>{props.store.cells().A1?.value}</span>
      <button type="button" disabled={!props.store.canEdit()}>
        Edit cell
      </button>
      <button
        type="button"
        onClick={() => {
          if (props.store.isOfficeWorkbook())
            mocks.exported = props.onExportOffice();
          else props.onExportXlsx(new Uint8Array([1]));
        }}
      >
        Download as Excel
      </button>
    </div>
  ),
}));

import UploadedWorkbook from './UploadedWorkbook';

const clients: QueryClient[] = [];
const imported = {
  sheets: [
    {
      name: 'Forecast',
      cells: {
        A1: { value: '=SUM(B1:C1)', numberFormat: '#,##0.00' },
        B1: { value: '12.5' },
        C1: { value: '2.5' },
      },
      rowCount: 200,
      columnWidths: {},
      metadata: {
        merges: ['A2:C2'],
        definedNames: [{ name: 'Rate', formula: '0.1' }],
      },
    },
  ],
  warnings: ['Charts are not imported.'],
};
function mount(props: Parameters<typeof UploadedWorkbook>[0] = {}) {
  const client = new QueryClient();
  clients.push(client);
  return render(() => (
    <QueryClientProvider client={client}>
      <Suspense fallback={<div>Outer fallback</div>}>
        <UploadedWorkbook {...props} />
      </Suspense>
    </QueryClientProvider>
  ));
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.load.mockResolvedValue(imported);
  mocks.create.mockResolvedValue('native-copy');
  mocks.save.mockResolvedValue(undefined);
  mocks.downloadStored.mockResolvedValue(true);
  mocks.owned.mockReturnValue(true);
  mocks.fileType = 'xlsx';
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
});

it('loads without suspending its host, exposes import notes, and preserves all data in the durably saved copy', async () => {
  let finish: (value: typeof imported) => void = () => {};
  mocks.load.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  mount();
  expect(screen.getByText('Opening spreadsheet')).toBeTruthy();
  expect(screen.queryByText('Outer fallback')).toBeNull();
  expect(mocks.create).not.toHaveBeenCalled();
  finish(imported);
  // The first conversion starts the Loro engine and writes every cell, which
  // takes longer than `findBy*`'s second on a busy runner.
  await screen.findByText('=SUM(B1:C1)', {}, { timeout: 5_000 });
  expect(
    screen.getByRole('button', { name: 'Edit cell' }).hasAttribute('disabled')
  ).toBe(true);
  expect(screen.getByText('Charts are not imported.')).toBeTruthy();
  let acknowledge = () => {};
  mocks.save.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        acknowledge = resolve;
      })
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit in Macro' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  expect(mocks.replace).not.toHaveBeenCalled();
  const doc = new LoroDoc();
  try {
    doc.import(mocks.save.mock.calls[0][1]);
    const [sheet] = readSpreadsheetWorkbook(doc);
    expect(sheet.cells).toEqual(imported.sheets[0].cells);
    expect(sheet.metadata).toEqual(imported.sheets[0].metadata);
  } finally {
    doc.free();
  }
  expect(mocks.create).toHaveBeenCalledWith({
    title: 'Imported budget',
    projectId: 'folder',
    source: 'spreadsheet-upload',
  });
  acknowledge();
  await waitFor(() =>
    expect(mocks.replace).toHaveBeenCalledWith({
      next: { type: 'spreadsheet', id: 'native-copy' },
      mergeHistory: true,
      referredFrom: 'entity-actions-menu',
    })
  );
});
it('keeps the source preview and retries the same copy after a failed durable save', async () => {
  mocks.owned.mockReturnValue(false);
  mocks.save.mockRejectedValueOnce(new Error('Disconnected'));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit in Macro' }));
  await waitFor(() => expect(mocks.failure).toHaveBeenCalledOnce());
  expect(screen.getByText('=SUM(B1:C1)')).toBeTruthy();
  expect(mocks.replace).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit in Macro' }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledOnce());
  expect(mocks.create).toHaveBeenCalledOnce();
  // Someone else's file: not in their folder.
  expect(mocks.create.mock.calls[0][0].projectId).toBeUndefined();
});
it('puts the copy in the folder the file was moved to while it was open', async () => {
  mount();
  const edit = await screen.findByRole('button', { name: 'Edit in Macro' });
  clients[0].setQueryData(
    documentMetadataQueryOptions('original-upload').queryKey,
    (metadata) => metadata && { ...metadata, projectId: 'new-folder' }
  );
  // The cache tells its readers a moment later.
  await new Promise((resolve) => setTimeout(resolve));
  fireEvent.click(edit);
  await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
  expect(mocks.create.mock.calls[0][0].projectId).toBe('new-folder');
});
it('shows import failures without offering conversion, and allows retry', async () => {
  mocks.load.mockRejectedValueOnce(new Error('Unsupported workbook'));
  mount();
  await screen.findByText('Unsupported workbook');
  expect(screen.queryByRole('button', { name: 'Edit in Macro' })).toBeNull();
  expect(mocks.create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('=SUM(B1:C1)');
});
it('downloads an Excel file as it was uploaded, even one that cannot be read', async () => {
  mocks.load.mockRejectedValueOnce(new Error('Unsupported workbook'));
  const onDownloadReady = vi.fn();
  mount({ onDownloadReady });
  await screen.findByText('Unsupported workbook');
  const [fromMenu] = onDownloadReady.mock.calls[0];
  expect(fromMenu('csv')).toBe(false);
  expect(fromMenu('xlsx')).toBe(true);
  expect(mocks.downloadStored).toHaveBeenLastCalledWith({
    id: 'original-upload',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Download as Excel' })
  );
  expect(mocks.downloadStored).toHaveBeenCalledTimes(2);
  expect(mocks.download).not.toHaveBeenCalled();
  await mocks.exported;
  // The editor then says so, instead of "downloaded".
  mocks.downloadStored.mockResolvedValueOnce(false);
  fireEvent.click(screen.getByRole('button', { name: 'Download as Excel' }));
  await expect(mocks.exported).rejects.toThrow('Unable to export');
});
it('makes an Excel file from an uploaded CSV file', async () => {
  mocks.fileType = 'csv';
  mount();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Download as Excel' })
  );
  expect(mocks.download).toHaveBeenCalledOnce();
  expect(mocks.downloadStored).not.toHaveBeenCalled();
});
