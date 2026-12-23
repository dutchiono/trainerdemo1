# Trainer launch UX review

> Historical baseline review. The checklist below describes the earlier fixture and proposed work, not the current deployed behavior. See [Jon's Builder Guide](JON-BUILDER-GUIDE.md) and [Athlete reminders](SCHEDULE-REMINDERS.md) for the current workflow and regression requirements.

The launch target is a website and installable home-screen experience, not an app-store app. Keep billing/domain work out of this pass.

## Acceptance exercised locally

- Synthetic coach creates, publishes and assigns a four-week plan with a week-four override; updating the master leaves the first athlete's assignment snapshot intact and does not assign it to a second athlete.
- A coach in a Los Angeles browser schedules in the organization's New York timezone. Rescheduling uses the same zone; nonexistent and repeated DST wall times are rejected rather than shifted silently.
- Athlete A sees the appointment, agenda and in-app 24-hour cue; athlete B doesn't see it. Cancellation removes the reminder. The restartable guide and signed-in launch route work in the browser.
- Signed-out launch and manifest/icon fetch work; actual installation, standalone relaunch, logout and updates still require Android Chrome and iPhone Safari device checks. These tests did not send external reminders.

## Highest-value UX work after this pass

1. Give coaches one Week view with appointments, programmed workouts and check-in deadlines visibly distinguished. Add overlap warnings, one-occurrence versus series edits if repeats are implemented, and gated athlete reschedule requests. [Kahunas calendar](https://help.kahunas.app/en/communication-and-scheduling/managing-your-schedule), [TrueCoach athlete rescheduling](https://help.truecoach.co/en/articles/9099548-client-changing-my-workout-schedule).
2. Preserve the master → athlete assignment flow. Make it quick to preview a dated phase, copy a week, save an athlete's evolved plan as a template and edit one athlete without modifying others. [Trainerize phased programs](https://help.trainerize.com/hc/en-us/articles/115004404763-What-is-a-Phased-Program-and-How-to-Build-One), [TrueCoach calendar-to-template](https://help.truecoach.co/en/articles/4753812-creating-a-program-from-the-client-workout-calendar).
3. Make Today a one-tap entry to Start or Resume, with the prescribed target and last logged result side by side. Design local workout drafts and reconnect before claiming offline logging; do not cache sensitive athlete pages. [Everfit Today](https://help.everfit.io/en/articles/5635436-walkthrough-today-screen), [Trainerize last-session autofill](https://help.trainerize.com/hc/en-us/articles/25453364076308-Auto-Fill-Exercise-Stats).
4. Let the coach choose habit/photo logging or calorie/protein/macro targets per athlete. Give athletes target-versus-actual and coaches a useful week summary. Don't start by building a food database. [Kahunas nutrition](https://help.kahunas.app/en/workouts-and-nutrition/nutrition-plans), [Trainerize nutrition modes](https://help.trainerize.com/hc/en-us/articles/360037291311-How-Can-Clients-Track-Their-Nutrition).
5. Keep Today reminders available without permission. An optional day-before appointment reminder can be the first external channel; keep email/push off until the athlete opts in. Distinguish due from missed, use the athlete's timezone for quiet hours, suppress completed items and recheck cancellations before sending. [Kahunas check-in prompts](https://help.kahunas.app/en/automation-and-ai/remind-clients-to-check-in), [iPhone Home Screen Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

Competitor observations above are from their own product documentation, not hands-on trials or feature-parity claims.
