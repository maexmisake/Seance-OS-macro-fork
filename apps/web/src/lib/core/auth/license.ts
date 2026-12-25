import { hasFeature } from '@core/constant/seanceScope';
import { useLicenseStatus } from '@core/context/user';
import { createMemo } from 'solid-js';

export function useHasPaidAccess() {
  const licenseStatus = useLicenseStatus();
  return createMemo((): boolean => {
    // Without plans, nothing is locked behind one.
    if (!hasFeature('billing')) return true;
    const status = licenseStatus();
    return status === 'trialing' || status === 'active';
  });
}
