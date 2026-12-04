export const agreementKeys = [
  "communicationAcknowledged",
  "checkInScheduleAcknowledged",
  "photoConsistencyAcknowledged",
  "officeHoursAcknowledged",
  "replyStructureAcknowledged",
] as const;

export const checkInKeys = [
  "averageWeight",
  "weekReflection",
  "trainingWins",
  "lifeWins",
  "habitsSupported",
  "habitsSuppressed",
  "painLevel",
  "hungerLevel",
  "waterOunces",
  "totalSleepHours",
  "selfImage",
  "directionReflection",
] as const;

export type OnboardingBillingMode = "assigned_or_select" | "assigned_only" | "select_plan";

export type OnboardingBillingConfig = {
  enabled: boolean;
  mode: OnboardingBillingMode;
  allowYearlyToggle: boolean;
  /** Default catalog service IDs offered during onboarding (empty = all active services) */
  defaultServiceIds: string[];
  /** Per-program overrides: programId -> serviceIds (or ["__SKIP__"] to skip billing for that program) */
  programServiceMap: Record<string, string[]>;
  heading: string;
  description: string;
};

export const SKIP_PROGRAM_BILLING = "__SKIP__";

export type OnboardingTemplateContent = {
  coachCommitments: string[];
  athleteCommitments: { key: (typeof agreementKeys)[number]; label: string }[];
  checkInPrompts: { key: (typeof checkInKeys)[number]; title: string; hint: string }[];
  billing: OnboardingBillingConfig;
};

export const defaultOnboardingBilling: OnboardingBillingConfig = {
  enabled: false,
  mode: "assigned_or_select",
  allowYearlyToggle: true,
  defaultServiceIds: [],
  programServiceMap: {},
  heading: "Choose your coaching plan",
  description:
    "Lock in your coaching plan with secure Stripe checkout. Your card details are encrypted directly by Stripe.",
};

export const defaultOnboardingTemplate: OnboardingTemplateContent = {
  coachCommitments: [
    "Coach, educate and stay one step ahead.",
    "Provide a clear roadmap, consistent value and honest referrals when another expert is needed.",
    "Respond during office hours: 9 AM–6 PM, within the next 24-hour working cycle.",
    "Set clear expectations, communicate on time and pursue results.",
    "Review Sunday check-ins and provide feedback Monday morning.",
  ],
  athleteCommitments: [
    {
      key: "communicationAcknowledged",
      label: "I will communicate through high days and low days so we can work as a team.",
    },
    {
      key: "checkInScheduleAcknowledged",
      label:
        "I understand structured check-ins are due by end of day Sunday; feedback follows Monday morning.",
    },
    {
      key: "photoConsistencyAcknowledged",
      label:
        "If I send progress photos, I will use the same format so we have a useful baseline.",
    },
    {
      key: "officeHoursAcknowledged",
      label:
        "I understand office hours are 9 AM–6 PM and messages outside them are answered in the next working cycle.",
    },
    {
      key: "replyStructureAcknowledged",
      label: "I will use the agreed reply structure so questions and answers stay clear.",
    },
  ],
  checkInPrompts: [
    {
      key: "averageWeight",
      title: "Average weight for the week",
      hint: "Use the average of this week's weigh-ins.",
    },
    {
      key: "weekReflection",
      title: "How did this week go for you?",
      hint: "Reflect on work, family, training and anything else affecting your capacity.",
    },
    { key: "trainingWins", title: "Biggest training win", hint: "" },
    { key: "lifeWins", title: "Biggest life win", hint: "" },
    { key: "habitsSupported", title: "What habits did you support?", hint: "" },
    { key: "habitsSuppressed", title: "What habits did you suppress?", hint: "" },
    {
      key: "painLevel",
      title: "How has your relationship with pain been this week?",
      hint: "Pain means irritation with a negative emotional response, during or after movement—especially when it lingers.",
    },
    {
      key: "hungerLevel",
      title: "How are your hunger levels?",
      hint: "1 = starving · 5 = completely satisfied",
    },
    { key: "waterOunces", title: "Average water per day", hint: "" },
    { key: "totalSleepHours", title: "Total sleep this week", hint: "" },
    {
      key: "selfImage",
      title: "How do you feel about yourself?",
      hint: "Describe your self-image and emotional state without judging or justifying it.",
    },
    {
      key: "directionReflection",
      title: "Do you feel you are moving in the direction you want to be?",
      hint: "",
    },
  ],
  billing: defaultOnboardingBilling,
};

export function normalizeOnboardingTemplate(value: unknown): OnboardingTemplateContent {
  if (!value || typeof value !== "object") return defaultOnboardingTemplate;
  const candidate = value as Partial<OnboardingTemplateContent>;
  const rawBilling =
    candidate.billing && typeof candidate.billing === "object"
      ? (candidate.billing as Partial<OnboardingBillingConfig>)
      : {};

  const mode: OnboardingBillingMode =
    rawBilling.mode === "assigned_only" ||
    rawBilling.mode === "select_plan" ||
    rawBilling.mode === "assigned_or_select"
      ? rawBilling.mode
      : defaultOnboardingBilling.mode;

  const programServiceMap: Record<string, string[]> = {};
  if (rawBilling.programServiceMap && typeof rawBilling.programServiceMap === "object") {
    for (const [programId, ids] of Object.entries(rawBilling.programServiceMap)) {
      if (Array.isArray(ids)) {
        programServiceMap[programId] = ids.filter((id): id is string => typeof id === "string");
      }
    }
  }

  return {
    coachCommitments: Array.isArray(candidate.coachCommitments)
      ? candidate.coachCommitments
      : defaultOnboardingTemplate.coachCommitments,
    athleteCommitments: Array.isArray(candidate.athleteCommitments)
      ? candidate.athleteCommitments
      : defaultOnboardingTemplate.athleteCommitments,
    checkInPrompts: Array.isArray(candidate.checkInPrompts)
      ? candidate.checkInPrompts
      : defaultOnboardingTemplate.checkInPrompts,
    billing: {
      enabled: Boolean(rawBilling.enabled),
      mode,
      allowYearlyToggle:
        typeof rawBilling.allowYearlyToggle === "boolean"
          ? rawBilling.allowYearlyToggle
          : defaultOnboardingBilling.allowYearlyToggle,
      defaultServiceIds: Array.isArray(rawBilling.defaultServiceIds)
        ? rawBilling.defaultServiceIds.filter((id): id is string => typeof id === "string")
        : [],
      programServiceMap,
      heading:
        typeof rawBilling.heading === "string" && rawBilling.heading.trim()
          ? rawBilling.heading.trim()
          : defaultOnboardingBilling.heading,
      description:
        typeof rawBilling.description === "string" && rawBilling.description.trim()
          ? rawBilling.description.trim()
          : defaultOnboardingBilling.description,
    },
  };
}

/**
 * Resolves which service IDs should be offered to an athlete in onboarding,
 * taking into account their assigned program override if configured.
 * Returns `{ skip: true }` if the program explicitly skips billing,
 * or `{ skip: false, serviceIds: string[] | null }` (`null` means all active services).
 */
export function resolveOnboardingProgramServices(
  billing: OnboardingBillingConfig,
  programId: string | null | undefined,
): { skip: boolean; serviceIds: string[] | null } {
  if (!billing.enabled) return { skip: true, serviceIds: [] };

  if (programId && billing.programServiceMap[programId]) {
    const mapped = billing.programServiceMap[programId];
    if (mapped.includes(SKIP_PROGRAM_BILLING)) {
      return { skip: true, serviceIds: [] };
    }
    if (mapped.length > 0) {
      return { skip: false, serviceIds: mapped };
    }
  }

  if (billing.defaultServiceIds.length > 0) {
    return { skip: false, serviceIds: billing.defaultServiceIds };
  }

  return { skip: false, serviceIds: null };
}
