import type { EntityData } from '@entity';
import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  vi.stubEnv('VITE_SEANCE_OFF', 'excel-editing');
  return { start: vi.fn() };
});
// Resolving a file type loads every block, whose clients would open websockets.
vi.mock('@service-storage/websocket', () => ({
  storageWS: { reconnectIfDisconnected: vi.fn() },
  createWebSocketJob: vi.fn(),
}));
vi.mock('@service-connection/websocket', () => ({
  ws: { addEventListener: vi.fn(), send: vi.fn() },
  state: () => 'closed',
  createConnectionBlockWebsocketEffect: vi.fn(),
  createConnectionWebsocketEffect: vi.fn(),
}));
vi.mock('@core/util/createFileDownload', () => ({
  startFileDownload: mocks.start,
}));
vi.mock('@queries/storage/document-download', () => ({
  storedDocumentDownloadSource: (id: string) => ({ stored: id }),
}));

import { makeDownloadAction } from './make-download-action';

it.each(['xlsx', 'xlsm'])(
  'offers an uploaded %s file as it was uploaded',
  async (fileType) => {
    const row: EntityData = {
      type: 'document',
      id: 'doc',
      name: 'Budget',
      ownerId: 'macro|owner@seance.local',
      fileType,
    };
    expect(makeDownloadAction().canExecute(row)).toBe(true);
    await makeDownloadAction().execute([row]);
    expect(mocks.start).toHaveBeenLastCalledWith({ stored: 'doc' });
  }
);
