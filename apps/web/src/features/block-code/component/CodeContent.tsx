import { createMemo, Show } from 'solid-js';
import { isHtmlFileType } from '../util/fileMode';
import { CodeMirror } from './CodeMirror';
import { HtmlPreview } from './HtmlPreview';

export type CodeBlockMode = 'code' | 'render';

export type CodeContentProps = {
  text: string;
  fileType?: string | null;
  readOnly: boolean;
  mode: CodeBlockMode;
  onTextChange: (text: string) => void;
  onSave: (text: string) => Promise<void>;
};

/**
 * Prop-driven code document body shared by the legacy block and Drive detail
 * hosts. Host chrome and persistence adapters stay outside this component.
 */
export function CodeContent(props: CodeContentProps) {
  const showHtmlPreview = () =>
    props.mode === 'render' && isHtmlFileType(props.fileType);
  // The editor owns pending writes. Switching to the preview must not
  // treat a failed save as the starting text of a new editor.
  const opened = createMemo<boolean>(
    (seen) => seen || !showHtmlPreview(),
    false
  );

  return (
    <>
      <Show when={opened()}>
        <div class="size-full" hidden={showHtmlPreview()}>
          <CodeMirror
            text={props.text}
            fileType={props.fileType}
            readOnly={props.readOnly}
            onTextChange={props.onTextChange}
            onSave={props.onSave}
          />
        </div>
      </Show>
      <Show when={showHtmlPreview()}>
        <HtmlPreview text={props.text} />
      </Show>
    </>
  );
}
