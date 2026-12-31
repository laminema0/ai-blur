const $ = id => document.getElementById(id), D = AIBlurRules.DEFAULTS;
const NOTES = {
  relaxed: 'Only when very sure. Misses more AI.',
  balanced: 'A middle ground.',
  strict: 'Guesses more often, and is wrong more often.'
}, GUESS = {
  tag: 'Shows “Might be AI” on the picture and leaves it visible.',
  blur: 'Hides more AI, but also real pictures, often digital art.',
  off: 'Only pictures with a sign of AI are touched.'
}, NAMES = { instagram: 'Instagram', threads: 'Threads', tiktok: 'TikTok', x: 'X' };
(async () => {
  let cfg = { ...D, ...await chrome.storage.local.get(D) };
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let site = null, who = '', net = '';
  try { const u = new URL(tab.url); if (/^https?:$/.test(u.protocol)) site = u.hostname.replace(/^www\./, ''); } catch {}
  if (site && (net = AIBlurRules.siteName(site))) who = AIBlurRules.handleOf(new URL(tab.url).pathname);
  const n = Number(await chrome.action.getBadgeText({ tabId: tab.id }).catch(() => 0)) || 0;

  function draw() {
    for (const k of ['enabled', 'images', 'videos', 'text', 'wait']) $(k).checked = cfg[k];
    document.querySelector(`[name=level][value=${cfg.level}]`).checked = true;
    $('levelNote').textContent = NOTES[cfg.level];
    document.querySelector(`[name=guess][value=${cfg.guess}]`).checked = true;
    $('guessNote').textContent = cfg.guess === 'blur' && cfg.level === 'strict' ? 'Blur it with Strict hides the most real pictures by mistake.' : GUESS[cfg.guess]; $('levelBox').hidden = cfg.guess === 'off';
    $('whoBox').hidden = !who || AIBlurRules.siteOff(site, cfg);
    if (who) { $('whoName').textContent = 'Pictures from @' + who; document.querySelector(`[name=who][value=${cfg.accounts[net + '/' + who] || 'auto'}]`).checked = true; }
    const saved = Object.entries(cfg.accounts); $('listBox').hidden = !saved.length; $('listName').textContent = `Your accounts (${saved.length})`;
    $('list').replaceChildren(...saved.sort().map(([key, choice]) => {
      const [s, ...h] = key.split('/'), li = document.createElement('li'), name = document.createElement('span'), info = document.createElement('small'), b = document.createElement('button');
      name.textContent = '@' + h.join('/') + ' '; info.textContent = `${NAMES[s] || s}, ${choice === 'blur' ? 'always blurred' : 'never blurred'}`; name.append(document.createElement('br'), info);
      b.textContent = 'Remove'; b.setAttribute('aria-label', 'Remove @' + h.join('/')); b.onclick = () => choose(s, h.join('/'), 'auto'); li.append(name, b); return li;
    }));
    $('rest').inert = !cfg.enabled;
    $('siteBox').hidden = !site;
    const here = site && !AIBlurRules.siteOff(site, cfg);
    $('siteWarn').hidden = !site || !AIBlurRules.offByDefault(site);
    if (site) { $('siteName').textContent = 'Run on ' + site; $('site').checked = here; }
    $('status').textContent = !cfg.enabled ? 'Switched off. Nothing is checked.' : !site ? 'Can’t run on this page' : !here ? 'Off on this site' : n ? `${n} blurred on this page` : 'Nothing blurred on this page';
  }
  const save = patch => { cfg = { ...cfg, ...patch }; chrome.storage.local.set(patch); draw(); };
  // The background page does the saving, so two open pages cannot overwrite each other.
  const choose = async (s, w, choice) => { await chrome.runtime.sendMessage({ type: 'account', site: s, who: w, choice }); cfg.accounts = (await chrome.storage.local.get({ accounts: {} })).accounts; draw(); };
  document.querySelectorAll('[name=who]').forEach(r => r.onchange = () => choose(net, who, r.value));
  document.querySelectorAll('[name=guess]').forEach(r => r.onchange = () => save({ guess: r.value }));
  for (const k of ['enabled', 'images', 'videos', 'text', 'wait']) $(k).onchange = e => save({ [k]: e.target.checked });
  document.querySelectorAll('[name=level]').forEach(r => r.onchange = () => save({ level: r.value }));
  $('site').onchange = e => {
    const special = AIBlurRules.offByDefault(site), without = (list, x) => list.filter(s => s !== x);
    const patch = { offSites: e.target.checked || special ? without(cfg.offSites, site) : [...cfg.offSites, site] };
    if (special) patch.allowSites = e.target.checked ? [...without(cfg.allowSites, special), special] : without(cfg.allowSites, special);
    save(patch);
  };
  draw();
  const health = await Promise.race([chrome.runtime.sendMessage({ type: 'health' }).catch(() => ({ error: 1 })), new Promise(r => setTimeout(() => r({ error: 1 }), 20000))]);
  if (!health || health.error) $('status').textContent = 'Checker not working. Restart Chrome.';
})();
