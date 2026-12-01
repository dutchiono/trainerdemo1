export const agreementKeys = ["communicationAcknowledged", "checkInScheduleAcknowledged", "photoConsistencyAcknowledged", "officeHoursAcknowledged", "replyStructureAcknowledged"] as const;
export const checkInKeys = ["averageWeight", "weekReflection", "trainingWins", "lifeWins", "habitsSupported", "habitsSuppressed", "painLevel", "hungerLevel", "waterOunces", "totalSleepHours", "selfImage", "directionReflection"] as const;

export type OnboardingTemplateContent = {
  coachCommitments: string[];
  athleteCommitments: { key: typeof agreementKeys[number]; label: string }[];
  checkInPrompts: { key: typeof checkInKeys[number]; title: string; hint: string }[];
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
    { key: "communicationAcknowledged", label: "I will communicate through high days and low days so we can work as a team." },
    { key: "checkInScheduleAcknowledged", label: "I understand structured check-ins are due by end of day Sunday; feedback follows Monday morning." },
    { key: "photoConsistencyAcknowledged", label: "If I send progress photos, I will use the same format so we have a useful baseline." },
    { key: "officeHoursAcknowledged", label: "I understand office hours are 9 AM–6 PM and messages outside them are answered in the next working cycle." },
    { key: "replyStructureAcknowledged", label: "I will use the agreed reply structure so questions and answers stay clear." },
  ],
  checkInPrompts: [
    { key: "averageWeight", title: "Average weight for the week", hint: "Use the average of this week's weigh-ins." },
    { key: "weekReflection", title: "How did this week go for you?", hint: "Reflect on work, family, training and anything else affecting your capacity." },
    { key: "trainingWins", title: "Biggest training win", hint: "" },
    { key: "lifeWins", title: "Biggest life win", hint: "" },
    { key: "habitsSupported", title: "What habits did you support?", hint: "" },
    { key: "habitsSuppressed", title: "What habits did you suppress?", hint: "" },
    { key: "painLevel", title: "How has your relationship with pain been this week?", hint: "Pain means irritation with a negative emotional response, during or after movement—especially when it lingers." },
    { key: "hungerLevel", title: "How are your hunger levels?", hint: "1 = starving · 5 = completely satisfied" },
    { key: "waterOunces", title: "Average water per day", hint: "" },
    { key: "totalSleepHours", title: "Total sleep this week", hint: "" },
    { key: "selfImage", title: "How do you feel about yourself?", hint: "Describe your self-image and emotional state without judging or justifying it." },
    { key: "directionReflection", title: "Do you feel you are moving in the direction you want to be?", hint: "" },
  ],
};

export function normalizeOnboardingTemplate(value: unknown): OnboardingTemplateContent {
  if (!value || typeof value !== "object") return defaultOnboardingTemplate;
  const candidate = value as Partial<OnboardingTemplateContent>;
  return {
    coachCommitments: Array.isArray(candidate.coachCommitments) ? candidate.coachCommitments : defaultOnboardingTemplate.coachCommitments,
    athleteCommitments: Array.isArray(candidate.athleteCommitments) ? candidate.athleteCommitments : defaultOnboardingTemplate.athleteCommitments,
    checkInPrompts: Array.isArray(candidate.checkInPrompts) ? candidate.checkInPrompts : defaultOnboardingTemplate.checkInPrompts,
  };
}
