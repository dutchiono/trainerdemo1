import assert from "node:assert/strict";
type Query = { name: string; exact?: boolean; includeHidden?: boolean };
type Locator = {
  locator(selector: string): Locator;
  getByText(label: string, options?: { exact?: boolean }): Locator;
  getByRole(role: string, options: Query): Locator;
  filter(options: { has: Locator }): Locator;
  count(): Promise<number>;
  textContent(): Promise<string | null>;
  inputValue(): Promise<string>;
  waitFor(options?: { state: "visible" | "hidden" }): Promise<void>;
  fill(value: string): Promise<void>;
  focus(): Promise<void>;
  click(): Promise<void>;
};
type Response = { url(): string; request(): { method(): string }; status(): number };
type Page = Locator & {
  goto(href: string): Promise<unknown>;
  reload(): Promise<unknown>;
  keyboard: { press(key: string): Promise<void> };
  waitForResponse(check: (response: Response) => boolean): Promise<Response>;
};

export async function verifyCoachAssignedHabits({
  page, origin, clientId, assignmentId,
}: {
  page: Page; origin: string; clientId: string; assignmentId: string;
}) {
  const href = origin + `/clients/${clientId}/programs/${assignmentId}`;
  const endpoint = origin + `/api/program-assignments/${assignmentId}/structure`;
  await page.goto(href);
  const heading = page.getByRole("heading", { name: "3. Habit days", exact: true });
  await heading.waitFor({ state: "visible" });
  const habits = heading.locator("..");
  const steps = habits.locator("details").filter({ has: page.locator("summary").getByText("Steps", { exact: true }) });
  assert.equal(await steps.count(), 1);
  assert.match(await steps.locator("summary").textContent() || "", /84 scheduled days/);
  const tests = { name: "Steps · Week 1 · Day 1 · Baseline steps", exact: true };
  const first = steps.getByRole("form", { ...tests, includeHidden: true });
  await first.waitFor({ state: "hidden" });

  // Open the real control by keyboard; the second activation closes it again.
  await steps.locator("summary").focus();
  await page.keyboard.press("Enter");
  assert.equal(await first.getByRole("textbox", { name: "Target" }).inputValue(), "6000 steps");
  assert.equal(await steps.getByRole("form", { name: "Steps · Week 7 · Day 1 · Single-day exception", exact: true }).getByRole("textbox", { name: "Target" }).inputValue(), "9000 steps");
  await page.keyboard.press("Enter");
  await first.waitFor({ state: "hidden" });

  // A distinct habit on the same day gets its own group; no duplicate whole-day actions.
  const manage = habits.locator("details").filter({ has: page.locator("summary").getByText("Manage habit days", { exact: true }) });
  await manage.locator(":scope > summary").click();
  const managedDay = manage.locator("details").filter({ has: page.locator("summary").getByText("Week 1 · Day 1 · Baseline steps", { exact: true }) });
  await managedDay.locator("summary").click();
  assert.equal(await managedDay.getByRole("button", { name: "Save day", exact: true }).count(), 1);
  await managedDay.getByRole("textbox", { name: "New habit" }).fill("Box breathing");
  await managedDay.getByRole("textbox", { name: "Target" }).fill("10 minutes");
  const added = page.waitForResponse((r) => r.url() === endpoint && r.request().method() === "POST");
  await managedDay.getByRole("button", { name: "Add habit", exact: true }).click();
  assert.equal((await added).status(), 200);
  const breathing = habits.locator("details").filter({ has: page.locator("summary").getByText("Box breathing", { exact: true }) });
  await breathing.locator("summary").waitFor();
  assert.match(await breathing.locator("summary").textContent() || "", /1 scheduled day/);
  await breathing.getByRole("textbox", { name: "Target", includeHidden: true }).waitFor({ state: "hidden" });
  await breathing.locator("summary").click();
  assert.equal(await breathing.getByRole("textbox", { name: "Target" }).inputValue(), "10 minutes");
  await steps.locator("summary").click();
  const stepsTarget = first.getByRole("textbox", { name: "Target" });
  await stepsTarget.fill("6200 steps");
  const saved = page.waitForResponse((r) => r.url() === endpoint && r.request().method() === "POST");
  await first.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal((await saved).status(), 200);

  await page.reload();
  await first.waitFor({ state: "hidden" });
  await steps.locator("summary").click();
  assert.equal(await stepsTarget.inputValue(), "6200 steps");
  assert.equal(await steps.getByRole("form", { name: "Steps · Week 1 · Day 2 · Baseline steps", exact: true }).getByRole("textbox", { name: "Target" }).inputValue(), "6000 steps");
  await breathing.locator("summary").click();
  assert.equal(await breathing.getByRole("textbox", { name: "Target" }).inputValue(), "10 minutes");
}
