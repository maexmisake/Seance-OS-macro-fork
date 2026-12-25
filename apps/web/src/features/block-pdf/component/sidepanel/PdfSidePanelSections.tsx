import { AskMacroButton } from '@app/features/chat/ChatWithAgentButton';
import { HeaderActionGroup } from '@components/app/HeaderActionGroup';
import {
  FileDetailsSection,
  FilePropertiesSection,
  SidePanel,
} from '@components/app/side-panel';
import { useBlockId } from '@core/block';
import { hasFeature } from '@core/constant/seanceScope';
import { blockMetadataSignal } from '@core/signal/load';
import { useBlockDocumentName } from '@core/util/currentBlockDocumentName';
import { Show } from 'solid-js';

export function PdfSidePanelSections() {
  return (
    <>
      <Show when={hasFeature('agents')}>
        <SidePanel.HeaderActions>
          <PdfHeaderActions />
        </SidePanel.HeaderActions>
      </Show>
      <FileDetailsSection order={20} />
      <FilePropertiesSection order={30} />
    </>
  );
}

function PdfHeaderActions() {
  const documentId = useBlockId();
  const name = useBlockDocumentName('Unknown Filename');
  const fileType = () => blockMetadataSignal()?.fileType;

  return (
    <HeaderActionGroup label="Actions">
      <AskMacroButton
        grouped
        entity={{
          type: 'document',
          id: documentId,
          name: name(),
          fileType: fileType(),
        }}
      />
    </HeaderActionGroup>
  );
}
