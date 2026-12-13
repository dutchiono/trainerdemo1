const fs = require('node:fs');
const path = require('node:path');
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.TRAINER_REDACTION_MAIL !== 'mock-only') {
  throw Error('Hosted fixture only');
}
const original = globalThis.fetch;
globalThis.fetch = async function(input, init) {
  if (String(input) !== 'https://api.resend.com/emails') return original.call(this, input, init);
  const data = JSON.parse(init.body);
  if (data.to[0] === 'fixture-mail-failure@example.test') {
    throw Error('SYNTHETIC_MAIL_TRANSPORT_DETAIL ' + data.to[0] + ' ' + data.text);
  }
  const reset = data.text.split('\n').find(x => x.startsWith('http://127.0.0.1:3121/client/reset'));
  if (!reset || data.to[0] !== 'fixture-athlete@example.test') throw Error('Unexpected fixture mail');
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'privacy-mail-link'), reset, {mode: 0o600, flag:'wx'});
  return new Response(null, {status:202});
};
