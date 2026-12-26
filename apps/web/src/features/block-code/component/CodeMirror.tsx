import { useBeforeLeave } from '@app/lib/split-router';
import { PaneContext } from '@app/lib/split-router/solid/context';
import { indentWithTab, toggleComment } from '@codemirror/commands';
import {
  closeSearchPanel,
  openSearchPanel,
  search,
  searchPanelOpen,
  setSearchQuery,
} from '@codemirror/search';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, type Panel } from '@codemirror/view';
import { toast } from '@core/component/Toast/Toast';
import { registerHotkey, useHotkeyDOMScope } from '@core/hotkey/hotkeys';
import { TOKENS } from '@core/hotkey/tokens';
import { fireAndForget } from '@core/util/fireAndForget';
import { holdPageForEdit } from '@core/util/reloadForNewerBuild';
import { downloadFile } from '@filesystem/download';
import {
  currentQueryAccount,
  isCurrentQueryAccount,
  type QueryAccount,
} from '@queries/auth/account-scope';
import { raceTimeout } from '@solid-primitives/promise';
import { debounce, throttle } from '@solid-primitives/scheduled';
import { confirmDialog } from '@ui';
import { basicSetup } from 'codemirror';
import {
  createEffect,
  createRoot,
  createSignal,
  getOwner,
  on,
  onCleanup,
  onMount,
  Show,
  useContext,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import { loadLanguageFromExtensionWithFallback } from '../util/languageSupport';
import { CodeSearchPanel } from './CodeSearchPanel';
import { macroThemeExtension } from './cmTheme';

/**
 * Read-only viewers keep a caret and can select text: `EditorState.readOnly`
 * rejects edits (including replace) while leaving the content focusable, which
 * `EditorView.editable.of(false)` would not. `inputmode` keeps the on-screen
 * keyboard out of the way on touch devices, where there is nothing to type.
 */
function readOnlyExtension(readOnly: boolean): Extension {
  return readOnly
    ? [
        EditorState.readOnly.of(true),
        EditorView.contentAttributes.of({ inputmode: 'none' }),
      ]
    : [];
}

async function loadCodeLanguage(fileType?: string | null): Promise<Extension> {
  if (fileType) {
    return loadLanguageFromExtensionWithFallback(fileType);
  }

  const { javascript } = await import('@codemirror/lang-javascript');
  return javascript({ jsx: true, typescript: true });
}

export type CodeMirrorProps = {
  text: string;
  fileType?: string | null;
  readOnly: boolean;
  onTextChange: (text: string) => void;
  onSave: (text: string) => Promise<void>;
};

// Parked tabs can be removed without running a navigation guard.
function offerClosedDraft(
  text: string,
  account: QueryAccount,
  release: () => void
) {
  createRoot((dispose) => {
    onCleanup(release);
    const download = async () => {
      if (!isCurrentQueryAccount(account)) return;
      const file = new Blob([text], { type: 'text/plain;charset=utf-8' });
      // A browser download can still be cancelled after the handoff.
      await downloadFile(file, 'Unsaved code.txt');
    };
    const id = toast.custom(
      {
        title: 'The code file closed without saving.',
        content: () => 'Check your download before discarding the draft.',
        dismissLabel: 'Discard draft',
        actions: [
          {
            label: 'Download draft',
            onClick: () => fireAndForget(download(), 'code-editor'),
          },
        ],
      },
      { persistent: true, onDismiss: dispose }
    );
    createEffect(() => {
      if (!isCurrentQueryAccount(account)) toast.dismiss(id);
    });
  });
}

export function CodeMirror(props: CodeMirrorProps) {
  let containerRef!: HTMLDivElement;

  const account = currentQueryAccount();
  let latestText = props.text;
  let lastSavedText = props.text;
  let pendingSave: Promise<void> | undefined;
  let saveQueued = false;
  let closed = false;
  let releaseEdit: (() => void) | undefined;

  const updateEditHold = () => {
    const dirty = latestText !== lastSavedText;
    // Losing write access does not make a local draft safe to discard.
    if (pendingSave || (!closed && dirty)) {
      releaseEdit ??= holdPageForEdit();
    } else if (releaseEdit) {
      const release = releaseEdit;
      releaseEdit = undefined;
      if (closed && dirty && isCurrentQueryAccount(account)) {
        offerClosedDraft(latestText, account, release);
      } else release();
    }
  };

  const saveNow = async (allowRetry = true): Promise<void> => {
    // Undo during a save can return to the old text before the newer write
    // lands. Compare with the saved text only after that write settles.
    if (pendingSave) {
      saveQueued = true;
      return;
    }
    if (props.readOnly || latestText === lastSavedText) return;
    if (account && !isCurrentQueryAccount(account)) return;

    retrySave.clear();
    const savingText = latestText;
    try {
      pendingSave = props.onSave(savingText);
      await pendingSave;
      lastSavedText = savingText;
    } catch (error) {
      console.error('error saving code document', error);
      if (!closed) {
        toast.failure('Could not save changes to the code file.');
        if (allowRetry && !saveQueued && !props.readOnly) retrySave();
      }
    } finally {
      pendingSave = undefined;
      if (saveQueued) {
        saveQueued = false;
        fireAndForget(saveNow(), 'code-editor');
      }
      updateEditHold();
    }
  };

  // Retry the last failed write once. Each accepted save creates a file version.
  const retrySave = debounce(() => saveNow(false), 5_000);
  const debouncedSave = debounce(saveNow, 500);
  const throttledSave = throttle(saveNow, 5_000);

  if (useContext(PaneContext)) {
    const owner = getOwner();
    const finishSaving = async () => {
      // Blur may have a write in flight with the latest edit queued behind it.
      await saveNow();
      while (pendingSave) await pendingSave.catch(() => undefined);
    };
    const confirmLeave = async (signal: AbortSignal) => {
      const draft = latestText;
      const stillLeaving = () => {
        if (closed || signal.aborted) return false;
        if (latestText === draft) return true;
        toast.alert('File kept open because you made another edit.');
        return false;
      };
      await raceTimeout(finishSaving(), 3_000);
      if (!stillLeaving()) return false;
      if (!releaseEdit) return true;

      return createRoot(async (dispose) => {
        signal.addEventListener('abort', dispose, { once: true });
        try {
          const leave = await confirmDialog(
            {
              title: 'Leave with unsaved changes?',
              body: 'Your code file has not finished saving. Leaving now could lose your changes.',
              confirmLabel: 'Leave anyway',
              cancelLabel: 'Keep editing',
              tone: 'danger',
            },
            { owner: getOwner() }
          );
          return leave && stillLeaving();
        } catch {
          // A rejected guard would let the router leave the file.
          return false;
        } finally {
          signal.removeEventListener('abort', dispose);
          dispose();
        }
      }, owner);
    };
    useBeforeLeave(({ signal }) => !releaseEdit || confirmLeave(signal), {
      descendants: true,
      params: true,
      search: ['inbox'],
    });
  }

  const readOnlyCompartment = new Compartment();
  const languageCompartment = new Compartment();

  const [languageExtension, setLanguageExtension] =
    createSignal<Extension | null>(null);
  let view: EditorView | undefined;
  let applyingExternalText = false;

  // The find bar lives in CodeMirror's panel slot (so match highlighting keeps
  // working) but renders through Solid, into the host element the panel hands
  // us, so it can use the app's own controls.
  const [searchPanel, setSearchPanel] = createSignal<{
    host: HTMLElement;
    view: EditorView;
  }>();
  const [searchPanelState, setSearchPanelState] = createSignal<EditorState>();

  const createSearchPanel = (panelView: EditorView): Panel => {
    const host = document.createElement('div');
    setSearchPanelState(panelView.state);
    setSearchPanel({ host, view: panelView });

    return {
      dom: host,
      top: true,
      mount() {
        // Solid fills the host in as a side effect of the signal write above,
        // so wait a tick before reaching for the field.
        queueMicrotask(() => {
          const input = host.querySelector<HTMLInputElement>('[main-field]');
          input?.focus();
          input?.select();
        });
      },
      update(update) {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.startState.readOnly !== update.state.readOnly ||
          update.transactions.some((transaction) =>
            transaction.effects.some((effect) => effect.is(setSearchQuery))
          )
        ) {
          setSearchPanelState(update.state);
        }
      },
      destroy() {
        setSearchPanel(undefined);
      },
    };
  };

  const [attach, scope] = useHotkeyDOMScope('code-mirror-editor');

  registerHotkey({
    hotkey: 'cmd+/',
    hotkeyToken: TOKENS.code.toggleComment,
    description: 'Toggle comment',
    scopeId: scope,
    keyDownHandler: () => {
      if (view) {
        toggleComment(view);
        return true;
      }
      return false;
    },
    runWithInputFocused: true,
  });

  registerHotkey({
    hotkey: 'cmd+f',
    hotkeyToken: TOKENS.code.find,
    description: 'Find in code',
    scopeId: scope,
    keyDownHandler: () => {
      if (!view) return false;
      openSearchPanel(view);
      return true;
    },
    runWithInputFocused: true,
  });

  registerHotkey({
    hotkey: 'escape',
    hotkeyToken: TOKENS.code.escape,
    description: 'Escape code editor',
    scopeId: scope,
    keyDownHandler: () => {
      if (!view) return false;
      // Escape closes the find bar before it gives up focus on the editor.
      if (searchPanelOpen(view.state)) {
        closeSearchPanel(view);
        return true;
      }
      view.contentDOM.blur();
      return true;
    },
    runWithInputFocused: true,
  });

  onMount(() => {
    attach(containerRef);
    const flush = () => fireAndForget(saveNow(), 'code-editor');
    window.addEventListener('online', flush);
    onCleanup(() => window.removeEventListener('online', flush));

    view = new EditorView({
      parent: containerRef,
      state: EditorState.create({
        doc: latestText,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          search({ top: true, createPanel: createSearchPanel }),
          readOnlyCompartment.of(readOnlyExtension(props.readOnly)),
          EditorView.domEventHandlers({ blur: flush }),
          languageCompartment.of([]),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged || applyingExternalText) return;
            latestText = update.state.doc.toString();
            props.onTextChange(latestText);
            updateEditHold();
            debouncedSave();
            throttledSave();
          }),
          macroThemeExtension,
        ],
      }),
    });

    let languageLoadId = 0;
    createEffect(
      on(
        () => props.fileType,
        async (fileType) => {
          const loadId = ++languageLoadId;
          const extension = await loadCodeLanguage(fileType);
          if (loadId === languageLoadId) setLanguageExtension(extension);
        }
      )
    );

    createEffect(() => {
      if (!view) return;
      const extension = languageExtension();
      view.dispatch({
        effects: languageCompartment.reconfigure(extension ? [extension] : []),
      });
    });

    createEffect(() => {
      const externalText = props.text;
      if (!view || externalText === latestText) return;
      // Loads have no revision. Keep preview and download on the local draft until it saves.
      if (pendingSave || latestText !== lastSavedText) {
        props.onTextChange(latestText);
        return;
      }

      latestText = externalText;
      lastSavedText = externalText;
      applyingExternalText = true;
      view.dispatch({
        changes: {
          from: 0,
          to: view.state.doc.length,
          insert: externalText,
        },
      });
      applyingExternalText = false;
    });

    createEffect(() => {
      if (!view) return;
      view.dispatch({
        effects: readOnlyCompartment.reconfigure(
          readOnlyExtension(props.readOnly)
        ),
      });
    });
  });

  onCleanup(() => {
    retrySave.clear();
    debouncedSave.clear();
    throttledSave.clear();
    closed = true;
    fireAndForget(saveNow(), 'code-editor');
    updateEditHold();
    view?.destroy();
  });

  return (
    <>
      <div
        // Full-frame mobile/tablet: the floating split chrome overlays the panel, so
        // the inset lives on the CodeMirror scroller — code rests below the
        // chrome but under-scrolls it.
        class="size-full overflow-auto touch:[&_.cm-scroller]:pt-(--mobile-content-inset-top) touch:[&_.cm-scroller]:pb-(--mobile-content-inset-bottom)"
        ref={containerRef}
      />
      <Show when={searchPanel()}>
        {(panel) => (
          <Portal mount={panel().host}>
            <CodeSearchPanel
              view={panel().view}
              state={searchPanelState() ?? panel().view.state}
            />
          </Portal>
        )}
      </Show>
    </>
  );
}
