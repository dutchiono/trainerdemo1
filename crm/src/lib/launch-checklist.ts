export const launchChecklist = [
  { key: "domain-buy", section: "Domain", title: "Choose and buy the business domain", owner: "Jon", href: "/launch-checklist#domain", detail: "Buy it in Jon's own registrar account so he owns the address permanently." },
  { key: "domain-connect", section: "Domain", title: "Connect the domain and professional email", owner: "Together", href: "/launch-checklist#domain", detail: "Miono points the domain to the live app, enables SSL, and connects the branded email address." },
  { key: "stripe-identity", section: "Stripe & billing", title: "Finish Stripe business and bank verification", owner: "Jon", href: "/billing", detail: "Stripe needs the legal business details and payout bank before real payments can settle." },
  { key: "stripe-packages", section: "Stripe & billing", title: "Finalize real coaching packages and prices", owner: "Together", href: "/billing", detail: "Confirm the actual products, prices, discounts, billing intervals, and cancellation terms." },
  { key: "stripe-live-test", section: "Stripe & billing", title: "Run and refund a small live checkout", owner: "Together", href: "/billing", detail: "Use a real card, confirm the webhook updates the CRM, then refund the payment in Stripe." },
  { key: "onboarding-copy", section: "Onboarding & check-ins", title: "Approve onboarding and weekly check-in wording", owner: "Jon", href: "/onboarding/setup", detail: "Read every prompt as the coach and make the language final." },
  { key: "onboarding-client-qa", section: "Onboarding & check-ins", title: "Complete the full flow in Client view", owner: "Jon", href: "/onboarding", detail: "Sign the agreement, set goals, submit a check-in, and confirm Monday feedback works." },
  { key: "program-qa", section: "Programs & media", title: "Spot-check every active program in Client view", owner: "Together", href: "/workouts", detail: "Confirm phases, weekly progression, exercise substitutions, cues, videos, and mobile logging." },
  { key: "nutrition-qa", section: "Programs & media", title: "Finalize nutrition targets and schedules", owner: "Jon", href: "/clients", detail: "Open each client, confirm calculator inputs, targets, meal timing, and coach notes." },
  { key: "sheets-qa", section: "Programs & media", title: "Approve Sheet sync and archive behavior", owner: "Together", href: "/data-sync", detail: "Share the Google files, run a comparison, review changes, publish the mirror, and verify an archive exists." },
  { key: "owner-account", section: "Security & handoff", title: "Set Jon's real owner email and password", owner: "Together", href: "/team", detail: "Jon must control his own owner login before launch." },
  { key: "remove-demo", section: "Security & handoff", title: "Disable demo accounts and remove test clients", owner: "Miono", href: "/team", detail: "Production should contain only real staff and intentional client records." },
  { key: "mobile-install", section: "Security & handoff", title: "Install and test the app on iPhone and Android", owner: "Together", href: "/dashboard", detail: "Test sign-in, Start Workout, check-ins, sound/haptics, and home-screen installation." },
  { key: "first-athlete", section: "Security & handoff", title: "Invite the first real athlete", owner: "Jon", href: "/clients", detail: "Use one real athlete as the final controlled launch before wider enrollment." },
] as const;

export const launchChecklistKeys = new Set<string>(launchChecklist.map((item) => item.key));
