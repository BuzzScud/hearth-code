// `hearth connect`: your hearth API key, typed in a line, without opening the app. It is /remote's Connect: the key is
// checked the same way (testForm), and only when that works is it saved the same way (savePlan, the key in the
// Keychain) with hearth switched on. The installer runs it.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { spawnSync } from 'node:child_process';
import { saveKey, removeKey, remoteLabel, validKey } from '../../../models/index.mjs';
import { saveSettings } from './store.mjs';
import { openForm, testForm, withTest, savePlan, toProfile, formWarning, sourceWord } from './remote-form.mjs';

const CONNECT_HELP = `hearth connect: save your hearth API key (hc_…, from hearth's API page).
  hearth connect             asks for the key
  --key KEY                  the key (else asked; --key-stdin reads it from a pipe)
  --model NAME               one of hearth's models (Connect picks hearth 4.0 when none is named)
  --save-anyway              keep it even when hearth does not answer now
  Checked first, then saved: the same as /remote → Connect. /remote changes it later.
`;

// What was typed after "hearth connect".
export function parseConnectArgs(a) {
  const out = { key: undefined, model: '', saveAnyway: false, help: false, bad: [] };
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    if (x === '-h' || x === '--help') out.help = true;
    else if (x === '--key') out.key = a[++i] ?? '';
    else if (x === '--key-stdin') out.key = readFileSync(0, 'utf8').trim();
    else if (x === '--model') out.model = a[++i] ?? '';
    else if (x === '--save-anyway') out.saveAnyway = true;
    else out.bad.push(x);
  }
  return out;
}

// A line typed at the terminal (the hidden one for a key), or null with no terminal.
function terminalAsker() {
  if (!process.stdin.isTTY) return null;
  const line = (q, hidden) => new Promise((ok) => {
    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    if (hidden) spawnSync('stty', ['-echo'], { stdio: ['inherit', 'ignore', 'ignore'] });
    rl.question(q, (answer) => {
      if (hidden) { spawnSync('stty', ['echo'], { stdio: ['inherit', 'ignore', 'ignore'] }); process.stderr.write('\n'); }
      rl.close();
      ok(answer.trim());
    });
  });
  return { line: (q) => line(q, false), secret: (q) => line(q, true) };
}

// One try: hearth's rows with this key (and model), checked. Answers { form, res }.
async function attempt(settings, { key, model }, check) {
  let form = openForm(settings, { source: 'hearth' });
  form = { ...form, keys: { ...form.keys, hearth: key }, modelPicked: Boolean(model) };
  if (model) form = { ...form, profiles: { ...form.profiles, hearth: { ...form.profiles.hearth, model } } };
  const res = await check(form);
  return { form: res.ok ? withTest(form, res, 'go') : form, res };
}

// Runs `hearth connect`; answers the exit code. io: { settings, ask, out, err, check }.
export async function connectCli(argv, { settings, ask = terminalAsker(), out = (t) => process.stdout.write(t), err = (t) => process.stderr.write(t), check = testForm } = {}) {
  const o = parseConnectArgs(argv);
  if (o.help) { out(CONNECT_HELP); return 0; }
  if (o.bad.length) { err(`hearth connect: I do not know "${o.bad.join(' ')}".\n${CONNECT_HELP}`); return 2; }
  let { key } = o;
  for (;;) {
    if (key === undefined) {
      if (!ask) { err('hearth connect: give the key (--key, or --key-stdin), or run it in a terminal to be asked.\n'); return 2; }
      key = await ask.secret('  hearth API key: ');
    }
    if (!key) { err('hearth connect: nothing typed; nothing saved.\n'); return 2; }
    if (!validKey(key)) { err('hearth connect: the API key has a space or a line break in it.\n'); return 2; }
    const { form, res } = await attempt(settings, { key, model: o.model }, check);
    const warn = formWarning(form);
    err(`\n  ${remoteLabel(toProfile(form))}\n`);
    for (const s of res.steps) err(`    ${s.ok ? '✓' : '✗'} ${s.text}\n`);
    if (warn?.tone === 'error') { err(`  ${warn.text}\n`); return 1; }
    if (res.ok || o.saveAnyway) {
      keepPlan(form, settings);
      err(`  ✓ Saved: hearth code runs on ${sourceWord('hearth')} (${remoteLabel(toProfile(form))}). /remote changes it later.\n`);
      return 0;
    }
    if (!ask) { err('  Nothing saved. --save-anyway keeps it when hearth is not answering for now.\n'); return 1; }
    const again = await ask.line('  Try another key? [Y/n] ');
    if (/^n/i.test(again)) { err('  Nothing saved.\n'); return 1; }
    key = undefined;
  }
}

// The window's sign-in (window/welcome.mjs, 29 Dec 2026): one pasted key, checked and kept as `hearth connect` keeps it.
// { ok, label } once saved; { ok: false, text } says why not, in a line the page shows under the key.
export async function connectWithKey(settings, key, { check = testForm, keep = keepPlan } = {}) {
  key = String(key ?? '').trim();
  if (!key) return { ok: false, text: 'Paste your key first: it starts with hc_.' };
  if (!validKey(key)) return { ok: false, text: 'That key has a space or a line break in it: copy it again.' };
  const { form, res } = await attempt(settings, { key, model: '' }, check);
  const warn = formWarning(form);
  if (warn?.tone === 'error') return { ok: false, text: warn.text };
  if (!res.ok) return { ok: false, text: res.steps.find((x) => !x.ok)?.text ?? 'hearth did not take that key.' };
  keep(form, settings);
  return { ok: true, label: remoteLabel(toProfile(form)) };
}

// The keys first (nothing is written when one cannot be kept), then settings.json: as the app's Connect does, on
// the file as it is when it saves (a window may have saved a service while this asked).
function keepPlan(form, settings) {
  for (const k of savePlan(form, settings, { connect: true }).keys) { if (k.op === 'save') saveKey(k.key, k.id, `hearth code · ${sourceWord(k.source)}`); else removeKey(k.id); }
  let plan;
  const next = saveSettings((now) => { plan = savePlan(form, now, { connect: true }); return { remotes: plan.remotes, ...(plan.removedServices ? { removedServices: plan.removedServices } : {}), ...(plan.remote ? { remote: plan.remote } : {}) }; });
  settings.remotes = next.remotes;
  if (plan.remote) settings.remote = next.remote;
}
