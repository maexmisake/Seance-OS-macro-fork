import { createSearchParamsCodec } from '@app/lib/split-router';
import { hasFeature } from '@core/constant/seanceScope';
import { z } from 'zod';
import type { HomeTab } from './types';

export const homeTabSearch = {
  namespace: 'home',
  // Noise lists emails only.
  schema: z.object({
    tab: z.enum(hasFeature('email') ? ['signal', 'noise'] : ['signal']),
  }),
  defaults: { tab: 'signal' as HomeTab },
};

export const homeTabSearchCodec = createSearchParamsCodec(homeTabSearch);
