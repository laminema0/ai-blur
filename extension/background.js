importScripts('policy.js', 'rules.js');
const { DEFAULTS, LEVELS, GUESS, siteOff, never, siteName, goodHandle } = AIBlurRules, SELF = chrome.runtime.getURL('').slice(0, -1);

// Web pages' processes may never read saved settings, only what they need (see 'settings' below).
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// hasDocument() is already true while the page is still loading and cannot answer yet,
// so everyone waits for the same creation promise first.
let ready = null, failures = 0, pageNo = 0;
function ensureOffscreen() {
  return ready ??= (async () => {
    if (await chrome.offscreen.hasDocument()) return;
    await chrome.offscreen.createDocument({
      url: 'offscreen.html?failed=' + failures, reasons: ['WORKERS'],
      justification: 'Runs the bundled image detection model on this device.'
    });
  })().catch(e => { ready = null; throw e; });
}
// Replaces a model page that stopped working. Many checks may notice at once; only the first one acts.
function replacePage(no) {
  if (no !== pageNo) return;
  pageNo++; failures++;
  ready = chrome.offscreen.closeDocument().catch(() => {}).then(() => { ready = null; return ensureOffscreen(); });
  ready.catch(() => { ready = null; });
}
const warm = () => ensureOffscreen().catch(() => {});
chrome.runtime.onStartup.addListener(warm);
chrome.runtime.onInstalled.addListener(() => { warm(); chrome.storage.local.remove('allowSites'); }); // allowSites: dropped in 2.0.3

const siteOf = sender => { try { return new URL(sender.tab.url).hostname.replace(/^www\./, ''); } catch { return ''; } };

// Only what concerns this site leaves here: its on/off state and the accounts you chose on it, never the full lists.
async function settingsFor(sender) {
  const v = { ...DEFAULTS, ...await chrome.storage.local.get(DEFAULTS) };
  let frame = ''; try { frame = new URL(sender.url).hostname.replace(/^www\./, ''); } catch {} // a LinkedIn box inside another site
  return {
    enabled: v.enabled === true && !siteOff(siteOf(sender), v) && !never(frame),
    images: v.images === true, videos: v.videos === true, text: v.text === true, wait: v.wait === true,
    level: Object.hasOwn(LEVELS, v.level) ? v.level : DEFAULTS.level,
    guess: GUESS.includes(v.guess) ? v.guess : DEFAULTS.guess,
    accounts: accountsOn(v.accounts, siteName(siteOf(sender)))
  };
}
const accountsOn = (all, site) => !site ? [] : Object.entries(all || {}).filter(([k]) => k.startsWith(site + '/')).map(([k, v]) => [k.slice(site.length + 1), v]);
// "Always blur" / "Never blur" this account. A page can only change accounts of the site it is on.
let saving = Promise.resolve();
function saveAccount(msg, sender) {
  const own = sender.origin === SELF, site = own ? msg.site : sender.frameId === 0 ? siteName(siteOf(sender)) : '';
  if (!site || typeof site !== 'string' || !/^[a-z]{1,12}$/.test(site) || !goodHandle(msg.who) || !['blur', 'show', 'auto'].includes(msg.choice)) return Promise.resolve({ error: 'refused' });
  return saving = saving.catch(() => {}).then(async () => {
    const { accounts } = await chrome.storage.local.get({ accounts: {} }), key = site + '/' + msg.who;
    if (msg.choice === 'auto') delete accounts[key];
    else if (!Object.hasOwn(accounts, key) && Object.keys(accounts).length >= 1000) return { error: 'full' };
    else accounts[key] = msg.choice;
    await chrome.storage.local.set({ accounts });
    return { ok: true };
  });
}
// Switched off must be visible on the icon, or it looks broken.
async function showPower() {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  await chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
  await chrome.action.setTitle({ title: enabled ? 'AI Blur' : 'AI Blur is switched off' });
  if (!enabled) for (const id of counts.keys()) chrome.action.setBadgeText({ tabId: id, text: null }).catch(() => {}); // let OFF show through
}
chrome.storage.onChanged.addListener(async (ch, area) => {
  if (area !== 'local') return;
  if (ch.enabled) showPower();
  for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { type: 'settings-changed' }).catch(() => {});
});

const counts = new Map(); // tabId -> Map(frameId -> number)
function setCount(tabId, frameId, n) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) return;
  if (!counts.has(tabId)) counts.set(tabId, new Map());
  const frames = counts.get(tabId);
  if (frameId === 0 && n === 0) frames.clear();
  if (frames.size < 200) frames.set(frameId, n);
  const total = [...frames.values()].reduce((a, b) => a + b, 0);
  chrome.action.setBadgeText({ tabId, text: total ? String(total) : null }).catch(() => {});
}
chrome.action.setBadgeBackgroundColor({ color: '#3a3f4b' });
showPower().catch(() => {});
chrome.tabs.onRemoved.addListener(id => { counts.delete(id); active.delete(id); });

// The model page may be closed by Chrome or be restarting itself, so ask again for a while.
async function toModel(job) {
  for (let i = 0; ; i++) {
    const no = pageNo;
    try {
      await ensureOffscreen(); const r = await chrome.runtime.sendMessage(job);
      if (r && !r.restart) return r;
      if (r) replacePage(no);
      throw new Error('no answer');
    } catch (e) { if (i >= 8) throw e; if (no === pageNo) ready = null; await new Promise(r => setTimeout(r, 250 * (i + 1))); }
  }
}

const active = new Map(), MAX_ACTIVE = 150; // checks in progress per tab, so no page can flood us
async function check(msg, sender) {
  const own = !sender.tab || sender.origin === SELF, tab = own ? -1 : sender.tab.id;
  if (!own && never(siteOf(sender))) return { error: 'refused' };
  const url = AIBlurPolicy.vet(msg.url, own ? null : sender.origin);
  if (!url) return { error: 'refused' };
  const n = active.get(tab) || 0; if (n >= MAX_ACTIVE) return { error: 'busy' };
  active.set(tab, n + 1);
  try {
    const job = { to: 'offscreen', url, frame: msg.frame === true, now: msg.now === true, video: msg.video === true, site: siteOf(sender) };
    return await toModel(job);
  } finally { active.set(tab, Math.max(0, (active.get(tab) || 1) - 1)); }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== 'object' || msg.to) return;
  if (msg.type === 'count' && sender.tab) { setCount(sender.tab.id, sender.frameId, msg.n); return; }
  if (msg.type === 'warm') { warm(); return; }
  const job = msg.type === 'settings' ? settingsFor(sender) : msg.type === 'account' ? saveAccount(msg, sender) : msg.type === 'check' ? check(msg, sender)
    : msg.type === 'health' && sender.origin === SELF ? toModel({ to: 'offscreen', health: true }) : null;
  if (!job) return;
  job.then(reply, () => reply({ error: 'failed' }));
  return true;
});
