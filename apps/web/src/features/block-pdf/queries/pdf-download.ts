import { toast } from '@core/component/Toast/Toast';
import { SELF_HOSTED } from '@core/constant/seanceScope';
import { anyAbortSignal } from '@core/util/abort-signal';
import type { DownloadSource } from '@core/util/createFileDownload';
import { catchToResult } from '@core/util/result';
import { storedDocumentDownloadSource } from '@queries/storage/document-download';
import { formatDocumentName } from '@service-storage/util/filename';
import { exportPdf } from '../websocket/export';

// The export job never answers when its websocket job is lost.
const EXPORT_TIMEOUT_MS = 60_000;

/**
 * Matches the viewer's Download without opening the viewer. Self-hosted
 * installations have no markup export worker, so warn and save the original.
 * The hosted viewer also falls back to the original if the export fails.
 */
export function exportedPdfDownloadSource(
  documentId: string,
  documentName: string
): DownloadSource {
  const name = formatDocumentName(documentName || 'Document', 'pdf', {
    caseInsensitiveSuffix: true,
  });
  const stored = storedDocumentDownloadSource(documentId);
  return {
    id: documentId,
    name,
    load: async (options) => {
      if (SELF_HOSTED) {
        return (await stored.load(options)).map(({ blob }) => {
          toast.alert(
            'The original PDF excludes workspace annotations and comments.'
          );
          return { blob, name };
        });
      }
      const exported = await catchToResult(() =>
        exportPdf({
          documentId,
          fileName: name,
          signal: anyAbortSignal([
            options.signal,
            AbortSignal.timeout(EXPORT_TIMEOUT_MS),
          ]),
        })
      );
      if (exported.isOk() || options.signal.aborted)
        return exported.map((blob) => ({ blob }));
      console.error('Unable to export PDF modifications', exported.error);
      return (await stored.load(options)).map(({ blob }) => ({ blob, name }));
    },
  };
}
