import { PillTabs } from '@components/app/mobile/PillTabs';
import { hasFeature } from '@core/constant/seanceScope';
import { Tabs } from '@ui';
import type { ActivityScope } from '../core/event';

export const SCOPE_TABS: { value: ActivityScope; label: string }[] = [
  { value: 'mine', label: 'You' },
  ...(hasFeature('teams') ? [{ value: 'team' as const, label: 'Team' }] : []),
];

/** The You / Team switch, as view tabs after the split header title. */
export function ActivityScopeTabs(props: {
  value: ActivityScope;
  onChange: (scope: ActivityScope) => void;
  ref?: (element: HTMLElement) => void;
}) {
  return (
    <Tabs
      ref={props.ref}
      aria-label="Whose activity"
      options={SCOPE_TABS}
      value={props.value}
      onChange={props.onChange}
    />
  );
}

/** The same switch as the touch pill strip, under the floating header. */
export function ActivityScopePills(props: {
  value: ActivityScope;
  onChange: (scope: ActivityScope) => void;
}) {
  return (
    <PillTabs
      items={SCOPE_TABS}
      value={props.value}
      onChange={props.onChange}
    />
  );
}
