import assert from "node:assert/strict";
import test from "node:test";
import {
  canSimulateStripePayment,
  simulatedSubscriptionPeriodEnd,
} from "./payment-simulation";

test("payment simulation is available only before Stripe is configured", () => {
  assert.equal(canSimulateStripePayment(false), true);
  assert.equal(canSimulateStripePayment(true), false);
});

test("simulated subscription periods cover monthly and yearly plans", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");

  assert.equal(
    simulatedSubscriptionPeriodEnd("month", now).toISOString(),
    "2026-01-31T00:00:00.000Z",
  );
  assert.equal(
    simulatedSubscriptionPeriodEnd("year", now).toISOString(),
    "2027-01-01T00:00:00.000Z",
  );
});
