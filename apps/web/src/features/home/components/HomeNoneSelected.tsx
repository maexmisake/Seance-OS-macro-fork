import {
  useViewShell,
  ViewShell,
  ViewSidebar,
} from '@app/components/view-shell';
import { setCreateMenuOpen } from '@app/features/command/Launcher';
import { t } from '@app/lib/i18n';
import EmptyStateDocGraphic from '@design/empty-state-doc.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import { EmptyStatePanel } from '@ui';
import { Show } from 'solid-js';

/** Home's idle pane in a build without agents, whose composer fills it otherwise. */
export function HomeNoneSelected() {
  const shell = useViewShell();
  return (
    <>
      <Show when={shell.aside.isCollapsed() || shell.aside.isOverlay()}>
        <ViewShell.TopBar>
          <ViewSidebar.Title caret={false}>Home</ViewSidebar.Title>
        </ViewShell.TopBar>
      </Show>
      <EmptyStatePanel
        centered
        class="min-h-0 flex-1"
        graphic={EmptyStateDocGraphic}
        title={t('passwords.select')}
        primaryAction={{
          label: t('nav.create'),
          icon: PlusIcon,
          onClick: () => setCreateMenuOpen(true),
        }}
      />
    </>
  );
}
