import { useFeatureFlag } from '@app/lib/analytics/posthog';
import { enableUniversalInput } from '@core/constant/featureFlags';
import { hasFeature } from '@core/constant/seanceScope';

/**
 * The rollout flag is the only control for enabling Universal Input, in a
 * build with agents: AI reads what is typed.
 */
export function useUniversalInputEnabled() {
  const flag = useFeatureFlag(enableUniversalInput);
  return () => hasFeature('agents') && !flag().loading && flag().enabled;
}
