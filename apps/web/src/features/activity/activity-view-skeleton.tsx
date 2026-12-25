import { ViewSkeleton } from '@app/components/view-shell/ViewSkeleton';
import { hasFeature } from '@core/constant/seanceScope';
import { ActivityFeedSkeleton } from './components/activity-feed-skeleton';

/** Activity while its code loads: the header with its scope tabs and the feed. */
export function ActivityViewSkeleton() {
  return (
    <ViewSkeleton.Root asidePreferenceKey="activity" aside={false}>
      <ViewSkeleton.Main
        title="Activity"
        tabs={hasFeature('teams') ? ['Mine', 'Team'] : undefined}
      >
        <ActivityFeedSkeleton label="Loading activity" count={10} />
      </ViewSkeleton.Main>
    </ViewSkeleton.Root>
  );
}
