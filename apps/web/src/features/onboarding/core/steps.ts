import { hasFeature, SELF_HOSTED } from '@core/constant/seanceScope';

const ALL_STEPS = [
  'welcome',
  'vision',
  'security',
  'work',
  'personal',
  'tools',
  'team',
  'plan',
  'routines',
] as const;
export type OnboardingStep = (typeof ALL_STEPS)[number];

/** Whether this build has something to set up in each step. */
const STEP_OFFERED: Record<OnboardingStep, boolean> = {
  // The opening slides present Macro's own service.
  welcome: !SELF_HOSTED,
  vision: !SELF_HOSTED,
  security: !SELF_HOSTED,
  work: hasFeature('email'),
  personal: hasFeature('email'),
  tools: hasFeature('integrations'),
  // Always: the password vault and team tasks belong to a team.
  team: true,
  plan: hasFeature('billing'),
  routines: hasFeature('automations'),
};

/** The steps this build goes through, in order. */
export const ONBOARDING_STEPS = ALL_STEPS.filter((step) => STEP_OFFERED[step]);

/** How the user left a step; analytics records it and skipping can fork. */
export type StepOutcome = 'completed' | 'skipped';

/** The opening slides that share the story stage's measured handoffs. */
export type StoryStep = Extract<
  OnboardingStep,
  'welcome' | 'vision' | 'security' | 'tools'
>;

export const isStoryStep = (step: OnboardingStep): step is StoryStep =>
  step === 'welcome' ||
  step === 'vision' ||
  step === 'security' ||
  step === 'tools';

export function nextOnboardingStep(
  step: OnboardingStep,
  outcome: StepOutcome
): OnboardingStep {
  // Without a first account, offering a second account would be misleading.
  const left = step === 'work' && outcome === 'skipped' ? 'personal' : step;
  const index = ONBOARDING_STEPS.indexOf(left);
  return ONBOARDING_STEPS[Math.min(index + 1, ONBOARDING_STEPS.length - 1)];
}

export function previousOnboardingStep(
  step: OnboardingStep
): OnboardingStep | undefined {
  const index = ONBOARDING_STEPS.indexOf(step);
  return index > 0 ? ONBOARDING_STEPS[index - 1] : undefined;
}

/** A `?step` value that names a current onboarding step. */
export function parseOnboardingStepParam(
  value: unknown
): OnboardingStep | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return undefined;
  return ONBOARDING_STEPS.find((step) => step === raw);
}

/**
 * Where to open the flow.
 * Checkout return, then saved progress (including legacy names), then a
 * `?step` link, then the first step. A Google sign-up return is passed in as
 * `work`. A step this build leaves out never opens.
 */
export function restoreOnboardingStep(
  saved: unknown,
  checkoutReturn = false,
  requestedStep?: unknown
): OnboardingStep {
  if (checkoutReturn && STEP_OFFERED.plan) return 'plan';
  const resumed = resumeSavedStep(saved);
  if (resumed && STEP_OFFERED[resumed]) return resumed;
  return parseOnboardingStepParam(requestedStep) ?? ONBOARDING_STEPS[0];
}

/** Migrate in-progress sessions from the previous flow without losing OAuth returns. */
function resumeSavedStep(saved: unknown): OnboardingStep | undefined {
  if (typeof saved !== 'string') return undefined;
  if (saved === 'email') return 'work';
  if (saved.startsWith('connect-')) return 'tools';
  if (saved === 'building' || saved === 'summary') return 'plan';
  return ONBOARDING_STEPS.find((step) => step === saved);
}
