// Synthetic test preload: route the single fixed Resend endpoint to a loopback fixture.
const port = Number(process.env.TRAINER_FIXTURE_RESEND_PORT);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || process.env.RESEND_API_KEY !== "fixture-only") {
  throw new Error("Resend preload requires a disposable local fixture");
}
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (input, init) => input === "https://api.resend.com/emails"
  ? fetchOriginal("http://127.0.0.1:" + port + "/emails", init)
  : fetchOriginal(input, init);
