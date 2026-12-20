import assert from "node:assert/strict";

type Locator = {
  locator(query: string): Locator;
  getByText(text: string, options?: { exact?: boolean }): Locator;
  getByRole(role: string, options: { name: string; exact?: boolean }): Locator;
  getByLabel(label: string, options?: { exact?: boolean }): Locator;
  waitFor(options?: { state: "visible" | "hidden" }): Promise<void>;
  click(): Promise<void>;
  fill(value: string): Promise<void>;
  count(): Promise<number>;
  getAttribute(name: string): Promise<string | null>;
  textContent(): Promise<string | null>;
};
type Route = {
  request(): { method(): string; postDataJSON(): unknown };
  fulfill(options: { status?: number; json: unknown }): Promise<void>;
};
type Page = Locator & {
  goto(href: string): Promise<unknown>;
  route(url: string, handler: (route: Route) => Promise<void>): Promise<void>;
  unroute(url: string): Promise<void>;
};

export async function verifyCoachTemplateAdditions({ page, origin, clientId, assignmentId }: {
  page: Page;
  origin: string;
  clientId: string;
  assignmentId: string;
}) {
  const path = `/api/program-assignments/${assignmentId}/template-additions`;
  const payloads: unknown[] = [];
  const tomorrow = "2030-01-08";
  const later = "2030-01-10";
  await page.route(origin + path, async (route) => {
    assert.equal(route.request().method(), "POST");
    const body = route.request().postDataJSON() as { action: string; fromDate?: string; previewToken?: string };
    payloads.push(body);
    if (body.action === "apply") {
      await route.fulfill({ json: { applied: 2, fromDate: later } });
      return;
    }
    const fromDate = body.fromDate ?? tomorrow;
    await route.fulfill({ json: {
      previewToken: "test-" + fromDate,
      fromDate,
      earliestDate: tomorrow,
      additions: payloads.length < 4 ? [{ title: "Mobility", target: "5 minutes", type: "HABIT", dates: [fromDate, "2030-01-12"] }] : [],
      skips: [{ reason: "alreadyAssigned", count: 1 }],
    } });
  });
  try {
    await page.goto(`${origin}/clients/${clientId}/programs/${assignmentId}`);
    const title = page.getByText("Apply template additions", { exact: true });
    await title.waitFor();
    const controls = title.locator("..");
    await title.click();
    assert.equal(payloads.length, 0, "opening the control must not send a request");
    await controls.getByRole("button", { name: "Preview additions", exact: true }).click();
    const preview = controls.getByRole("region", { name: "Template additions preview", exact: true });
    await preview.getByText("2 scheduled items to add", { exact: true }).waitFor();
    assert.deepEqual(payloads, [{ action: "preview" }]);
    await preview.getByText("Show dates for Mobility", { exact: true }).click();
    await preview.getByText("Jan 12, 2030", { exact: true }).waitFor();
    assert.equal(await controls.getByLabel("Start date", { exact: true }).getAttribute("min"), tomorrow);
    await preview.getByText("Skipped items", { exact: true }).click();
    await preview.getByText("Already assigned or individually edited: 1", { exact: true }).waitFor();
    await controls.getByLabel("Start date", { exact: true }).fill(later);
    await preview.waitFor({ state: "hidden" });
    assert.equal(await controls.getByRole("button", { name: "Apply to this assignment", exact: true }).count(), 0);
    await controls.getByRole("button", { name: "Preview additions", exact: true }).click();
    await preview.getByText("2 scheduled items to add", { exact: true }).waitFor();
    await preview.getByRole("button", { name: "Apply to this assignment", exact: true }).click();
    await controls.getByText("Added 2 scheduled items to this assignment from Jan 10, 2030.", { exact: true }).waitFor();
    assert.deepEqual(payloads, [
      { action: "preview" }, { action: "preview", fromDate: later },
      { action: "apply", fromDate: later, previewToken: "test-" + later },
    ]);
    await controls.getByRole("button", { name: "Preview additions", exact: true }).click();
    await preview.getByText("No new items to add", { exact: true }).waitFor();
    assert.equal(await preview.getByRole("button", { name: "Apply to this assignment", exact: true }).count(), 0);
  } finally {
    await page.unroute(origin + path);
  }
}
