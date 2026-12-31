(() => {
  const R = globalThis.AIBlurRules, root = document.documentElement;
  if (!root || !R) return;
  // A frame of another site inside LinkedIn: stay out of it as well.
  if ([location.origin, ...location.ancestorOrigins || []].some(o => { try { return R.never(new URL(o).hostname); } catch { return false; } })) { root.toggleAttribute('data-aiblur-off', true); return; }
  const PATIENCE = 10000;      // Show unchecked media after this long rather than hide it forever.
  const SAMPLES = 12, SAMPLE_GAP = 1200; // first frames quickly, later ones further apart (see sample)
  let cfg = { ...R.DEFAULTS }, started = false, mine = new Map(); // mine: accounts on this site you chose to blur or show
  const state = new WeakMap(); // element -> what we know about it
  const labels = new Map();    // label element -> reason
  const blurred = new Set(), tagged = new Set(), badges = new Map();

  const host = (() => {
    try { return (location.hostname || new URL(document.referrer || location.ancestorOrigins?.[0]).hostname).replace(/^www\./, ''); }
    catch { return ''; }
  })();
  /* ---------- settings ---------- */
  let flags = null;
  function writeFlags() {
    for (const k in flags) if (root.hasAttribute('data-aiblur-' + k) !== flags[k]) root.toggleAttribute('data-aiblur-' + k, flags[k]);
  }
  function applySettings() {
    const off = !cfg.enabled;
    flags = { off, noimg: !cfg.images, novid: !cfg.videos, notext: !cfg.text, nowait: !cfg.wait };
    writeFlags();
    if (!off && !started) start();
    if (started) { allMedia().forEach(el => { decide(el); media(el); }); scanSoon(document.body); }
    refreshBadges();
  }
  const active = () => !!flags && !flags.off;
  async function loadSettings() {
    const v = await ask({ type: 'settings' });
    if (v.error) { if (!flags) root.toggleAttribute('data-aiblur-off', true); return; } // extension not answering: do not hide the page forever
    cfg = v; mine = new Map(v.accounts); applySettings();
  }
  async function ask(msg) {
    try { return await chrome.runtime.sendMessage(msg) || { error: 'no reply' }; }
    catch (e) { return { error: String(e) }; }  // Extension was updated or removed under this page.
  }

  loadSettings();
  chrome.runtime.onMessage.addListener((msg, sender) => { if (sender.id === chrome.runtime.id && msg?.type === 'settings-changed') loadSettings(); });

  /* ---------- the page must not undo a blur ---------- */
  const wanted = new WeakMap(), fights = new WeakMap(); // element -> the mark we gave it
  function guard(el, name) {
    if (el === root) { if (flags) writeFlags(); return; }
    const want = wanted.get(el)?.[name]; if (want === undefined || el.getAttribute(name) === want) return;
    const n = (fights.get(el) || 0) + 1; fights.set(el, n);
    if (n > 50) { el.style.setProperty('visibility', want === 'ai' ? 'hidden' : '', 'important'); return; } // a page that keeps fighting loses the picture
    want === null ? el.removeAttribute(name) : el.setAttribute(name, want);
  }
  function mark(el, name, v) {
    wanted.set(el, { ...wanted.get(el), [name]: v });
    if (v === null) el.removeAttribute(name); else if (el.getAttribute(name) !== v) el.setAttribute(name, v);
  }

  /* ---------- deciding ---------- */
  function set(el, v) {
    mark(el, 'data-aiblur', v);
    if (v === 'ai') blurred.add(el); else blurred.delete(el);
    if (v === 'maybe') tagged.add(el); else tagged.delete(el);
    refreshSoon();
  }
  const sayAi = new Set();
  // Proof blurs. The picture model alone is only a guess, and by default a guess gets a small tag instead.
  // Many sites lay a cover picture over the video. Both must get the same answer, or the cover shows what the blur hides.
  const allVideos = document.getElementsByTagName('video');
  function twin(el) {
    if (!allVideos.length && !roots.size) return null;
    const other = el.tagName === 'IMG' ? 'video' : 'img', r = el.getBoundingClientRect(); if (r.width < 100 || r.height < 100) return null;
    for (let p = el.parentElement, i = 0; p && i < 10; p = p.parentElement, i++) for (const o of p.querySelectorAll(other)) {
      const q = o.getBoundingClientRect(), w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
      if (w > 0 && h > 0 && w * h > .7 * Math.max(r.width * r.height, q.width * q.height)) return o;
    }
    return null;
  }
  function decide(el, again) {
    const s = state.get(el); if (!s) return;
    const who = author(el), choice = who && mine.get(who);
    if (choice === 'show') { s.why = null; set(el, 'ok'); return; }
    const pair = twin(el), t = pair && state.get(pair);
    const proof = choice === 'blur' ? `You chose to blur @${who}` : s.label || s.source || s.meta || accountWhy(who) || (t && (t.label || t.source || t.meta));
    const sure = x => x.done && x.p >= R.LEVELS[cfg.level], film = t && [s, t].find(x => x.scores.length >= 3); // a few frames say more than one cover
    const guess = !proof && (film ? sure(film) : sure(s) || (!!t && sure(t)));
    if (t && !again) { const before = wanted.get(pair)?.['data-aiblur']; queueMicrotask(() => { if (state.get(pair) === t && before !== 'shown') decide(pair, true); }); }
    s.why = proof || (guess ? 'Might be AI' : null);
    if (proof || (guess && cfg.guess === 'blur')) set(el, s.revealed ? 'shown' : 'ai');
    else if (guess && cfg.guess === 'tag') set(el, 'maybe');
    else if (s.done || s.tiny) set(el, 'ok');
    else if (wanted.get(el)?.['data-aiblur']) { mark(el, 'data-aiblur', null); blurred.delete(el); tagged.delete(el); } // no longer decided: check it
  }
  function fresh(el, key) {
    const s = { key, p: 0, scores: [], done: false };
    state.set(el, s); blurred.delete(el); tagged.delete(el); mark(el, 'data-aiblur', null);
    return s;
  }
  function patience(el, s) {
    s.timer ??= setTimeout(() => { if (state.get(el) === s && !s.done) { s.done = true; decide(el); } }, PATIENCE);
  }
  function finish(el, s, r) {
    if (state.get(el) !== s) return;
    clearTimeout(s.timer);
    if (!r.error) { s.meta = r.reason; s.p = r.p || 0; }
    s.done = true; decide(el);
  }

  // Puzzle pictures must stay readable, or people cannot get past them.
  const CAPTCHA = '[id*="captcha" i],[class*="captcha" i],[data-testid*="captcha" i]';
  const captchaFrame = /(^|\.)(hcaptcha\.com|arkoselabs\.com|funcaptcha\.com|challenges\.cloudflare\.com|recaptcha\.net)$/.test(location.hostname) || /^\/recaptcha\//.test(location.pathname);

  /* ---------- components with their own hidden page tree (shadow DOM) ---------- */
  const roots = new Set(), hosts = new Map(); // roots we watch; custom elements that may still open one
  let sheet;
  const allMedia = () => [document, ...roots].flatMap(r => [...r.querySelectorAll('img,video')]);
  const outer = el => { for (let r; (r = el.getRootNode()) instanceof ShadowRoot;) el = r.host; return el; };
  function mediaIn(box) {
    const m = [...box.querySelectorAll('img,video')];
    for (const r of roots) if (box.contains(outer(r.host))) m.push(...r.querySelectorAll('img,video'));
    return m;
  }
  function adopt(host) {
    let r; try { r = host.shadowRoot || chrome.dom.openOrClosedShadowRoot(host); } catch {}
    if (!r) return false;
    if (roots.has(r)) return true;
    roots.add(r);
    if (!sheet) {
      const on = k => `:host-context(html:not([data-aiblur-off]):not([data-aiblur-${k}]))`;
      const wait = k => `:host-context(html:not([data-aiblur-off]):not([data-aiblur-nowait]):not([data-aiblur-${k}]))`;
      sheet = new CSSStyleSheet();
      sheet.replaceSync(`${wait('noimg')} img:not([data-aiblur]),${wait('novid')} video:not([data-aiblur]){filter:blur(24px)!important;clip-path:inset(0)!important;transition:none!important}
        ${on('noimg')} img[data-aiblur="ai"],${on('novid')} video[data-aiblur="ai"]{filter:blur(32px) saturate(.4)!important;clip-path:inset(0)!important;transition:none!important}
        ${on('notext')} [data-aiblur-text="ai"]{filter:blur(7px)!important;user-select:none!important}`);
    }
    try { r.adoptedStyleSheets = [...r.adoptedStyleSheets, sheet]; }
    catch { const st = document.createElement('style'); st.textContent = [...sheet.cssRules].map(c => c.cssText).join(''); r.append(st); }
    watch(r); listen(r);
    for (const n of r.children) { each(n, media); findHosts(n); }
    scanSoon(host);
    return true;
  }
  function findHosts(n) {
    const test = e => { if (e.localName.includes('-') && e !== layer && !adopt(e)) hosts.set(e, 0); };
    test(n); n.querySelectorAll('*').forEach(test);
  }
  function retryHosts() {
    for (const [h, tries] of hosts) if (!h.isConnected || tries > 40 || adopt(h)) hosts.delete(h); else hosts.set(h, tries + 1);
    for (const r of roots) if (!r.host.isConnected) roots.delete(r);
  }

  /* ---------- images ---------- */
  // Checks start several screens ahead, so pictures are decided before they scroll into view.
  // scrollMargin does the same inside panels that scroll on their own (many feeds do).
  const AHEAD = '4000px 800px', AT_ONCE = 4;
  const near = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    near.unobserve(e.target);
    e.target.tagName === 'VIDEO' ? checkPoster(e.target) : queue(e.target);
  }), { rootMargin: AHEAD, scrollMargin: AHEAD });

  // Waiting pictures: always take the one the reader will reach first, judged at the moment of starting.
  const line = new Set(); let running = 0;
  function queue(img) { line.add(img); setTimeout(next, 0); }
  function distance(el) {
    const r = el.getBoundingClientRect();
    return r.top >= innerHeight ? r.top - innerHeight : r.bottom <= 0 ? 2 * -r.bottom : -1; // above the screen counts double
  }
  function next() {
    while (running < AT_ONCE && line.size) {
      let best = null, d = Infinity;
      for (const el of line) { if (!el.isConnected) { line.delete(el); continue; } const x = distance(el); if (x < d) { d = x; best = el; } }
      if (!best) return;
      line.delete(best); running++;
      // A slow server must not hold up the others.
      Promise.race([checkImage(best), new Promise(r => setTimeout(r, 3000))]).catch(() => {}).finally(() => { running--; next(); });
    }
  }

  function media(el) {
    if (!started) return;
    el.tagName === 'VIDEO' ? video(el) : image(el);
  }
  // Thumbnails hide the traces the model looks for. If the page itself lists a larger version, judge that one.
  function larger(img) {
    const have = img.naturalWidth || img.width * devicePixelRatio; // not loaded yet: go by its size on the page
    if (!have || Math.min(have, img.naturalHeight || img.height * devicePixelRatio) >= 400) return null;
    let best = null;
    const sets = [img.srcset, ...(img.parentElement?.tagName === 'PICTURE' ? [...img.parentElement.querySelectorAll('source')].map(s => s.srcset) : [])];
    for (const set of sets) for (const m of (set || '').slice(0, 20000).matchAll(/(\S*[^\s,])\s+(\d+(?:\.\d+)?)([wx])/g)) {
      const w = m[3] === 'w' ? Number(m[2]) : Number(m[2]) * (img.width || have);
      if (w <= have * 1.3 || w > 2000) continue;
      if (!best || (best.w < 640 ? w > best.w : w >= 640 && w < best.w)) best = { w, url: m[1] };
    }
    try { return best && new URL(best.url, document.baseURI).href; } catch { return null; }
  }
  // Some sites state in their page code which pictures are AI-made (schema.org / IPTC markers).
  const declared = new Set(), nameOf = u => { try { const l = new URL(u, document.baseURI); return l.pathname.length > 1 ? l.host + l.pathname : ''; } catch { return ''; } };
  let readScripts = new WeakSet();
  function readPageCode() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      if (readScripts.has(s) || !s.textContent) continue; readScripts.add(s);
      if (s.textContent.length > 500000 || !/trainedAlgorithmicMedia/i.test(s.textContent)) continue;
      let left = 5000;
      const walk = o => {
        if (!o || typeof o !== 'object' || left-- < 0) return;
        if (/trainedAlgorithmicMedia$/i.test(String(o.digitalSourceType?.['@id'] || o.digitalSourceType || '')))
          for (const u of [o.contentUrl, o.url, o.thumbnailUrl].flat()) if (typeof u === 'string' && nameOf(u)) declared.add(nameOf(u));
        Object.values(o).forEach(walk);
      };
      try { walk(JSON.parse(s.textContent)); } catch {}
    }
    if (declared.size) for (const el of allMedia()) { const s = state.get(el); if (s && !s.label && declared.has(nameOf(s.key))) { s.label = 'The page says it is AI-generated'; decide(el); } }
  }

  // On social sites: who posted this? The first profile link in the post, or the profile page we are on.
  const site = R.siteName(location.hostname), social = !!site;
  const profileLink = box => [...box.querySelectorAll('a[href^="/"]')].find(a => { const h = R.handleOf(a.getAttribute('href')); return h && a.textContent.trim().replace(/^@/, '').toLowerCase() === h; });
  function author(el) {
    if (!social) return '';
    const post = el.closest('article,[data-testid="tweet"],[data-e2e="recommend-list-item-container"]');
    if (post) {
      const a = post.querySelector('[data-testid="User-Name"] a[href^="/"]') || profileLink(post) || post.querySelector('a[href^="/"]');
      return a ? R.handleOf(a.getAttribute('href')) : '';
    }
    if (!el.closest('main')) return '';
    const page = R.handleOf(location.pathname); if (page) return page;
    const own = /^\/([\w.]+)\/(?:p|reel|video|status)\//.exec(el.closest('a[href]')?.getAttribute('href') || ''); if (own) return R.handleOf('/' + own[1]);
    const s = state.get(el); if (!s || s.who || (s.looked = (s.looked || 0) + 1) > 8) return s?.who || '';
    // A single post or reel: the nearest name around it. A box with many pictures (a grid) belongs to nobody.
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const a = profileLink(p); if (a) return s.who = R.handleOf(a.getAttribute('href'));
      if (p.localName === 'main') break;
    }
    return '';
  }
  function accountWhy(who) {
    return !who ? null : R.known(site, who) ? 'Known AI or virtual account' : R.aiAccount('/' + who) ? 'Posted by an AI account' : sayAi.has(who) ? 'This account says it posts AI images' : null;
  }
  // sayAi: accounts whose own description says they post AI pictures. Kept only in this tab's memory, gone when it closes.
  function readBio() {
    const who = social && R.handleOf(location.pathname); if (!who || sayAi.has(who)) return;
    const boxes = document.querySelectorAll('main header,[data-testid="UserName"],[data-testid="UserDescription"],[data-e2e="user-title"],[data-e2e="user-subtitle"],[data-e2e="user-bio"]');
    let text = '', mine = false;
    for (const b of boxes) {
      const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      for (let t; (t = walk.nextNode()) && text.length < 3000;) {
        if (t.data.trim().replace(/^@/, '').toLowerCase() === who) mine = true;       // still showing the previous profile otherwise
        if (!t.parentElement.closest('a,ul,button,script,style')) text += t.data + (t.data.length > 2 ? '\n' : ' '); // links name other people
      }
    }
    if (!mine || !R.aiBio(text)) return;
    sayAi.add(who);
  }

  const exempt = el => captchaFrame || !!el.closest(CAPTCHA);
  function image(img) {
    if (exempt(img)) { set(img, 'ok'); return; }
    // Not chosen yet by the browser (it picks from a list), or held back by the page until you get close.
    const src = img.currentSrc || (img.srcset ? '' : img.src);
    if (!img.complete || !src || /^data:/i.test(src)) prepare(img);
    if (!src) return;
    let s = state.get(img);
    if (!s || s.key !== src) s = fresh(img, src);
    if (s.done || s.sent) { if (s.done) decide(img); return; }
    const r = img.getBoundingClientRect();
    const loaded = img.complete && img.naturalWidth > 0;
    const tiny = loaded && (img.naturalWidth < 100 || img.naturalHeight < 100) || (r.width > 0 && r.height > 0 && (r.width < 64 || r.height < 64));
    if (tiny && !loaded) return;             // probably an icon; look again once it has loaded
    if (tiny || /^data:image\/svg|\.svg(?:[?#]|$)/i.test(src)) {
      // Not marked as checked for good: the same picture may be enlarged later.
      set(img, 'ok'); s.tiny = true; if (img.naturalWidth >= 100 && img.naturalHeight >= 100) grow.observe(img);
      return;
    }
    s.tiny = false;
    try { if (R.aiHost(new URL(src, location.href).hostname)) s.source = 'Hosted by an AI image service'; } catch {}
    if (R.caption(img.alt) || R.caption(img.title) || R.tagIn(img.alt)) s.label = 'Described as AI-generated';
    if (s.source || s.label) { s.done = true; decide(img); return; }
    if (social) { decide(img); if (wanted.get(img)?.['data-aiblur']) return; }        // decided by who posted it
    if (prepared.get(img) === src) checkImage(img); else near.observe(img);  // already asked early: no need to wait in line
  }
  // Pages that load pictures late often name the address beforehand. Check that one early; the answer is then ready.
  const LATE = ['data-delayed-url', 'data-src', 'data-lazy-src', 'data-original'], prepared = new WeakMap();
  function prepare(img) {
    const a = LATE.map(n => img.getAttribute(n)).find(Boolean); if (!a || prepared.has(img)) return;
    try { const url = new URL(a, document.baseURI).href; if (/^https?:/.test(url)) { prepared.set(img, url); near.observe(img); } } catch {}
  }
  const grow = new ResizeObserver(es => es.forEach(({ target, contentRect: c }) => {
    if (c.width < 64 || c.height < 64) return;
    grow.unobserve(target);
    const s = state.get(target); if (s?.tiny) { mark(target, 'data-aiblur', null); image(target); }
  }));
  async function checkImage(img) {
    const s = state.get(img), early = prepared.get(img);
    if (early && (!s || s.key !== early)) { await ask({ type: 'check', url: early, now: false }); if (!s) return; }
    if (!s || state.get(img) !== s || s.sent || s.done) return;
    s.sent = true; patience(img, s);
    const b = img.getBoundingClientRect(), now = b.bottom > 0 && b.top < innerHeight; // on screen goes first
    let url = s.key;
    if (/^blob:/i.test(url)) {           // blob: images exist only inside this page
      try { url = await toData(await (await fetch(url)).blob()); }
      catch { url = drawn(img, img.naturalWidth, img.naturalHeight); }
    }
    const big = url && larger(img);
    let r = big ? await ask({ type: 'check', url: big, now }) : { error: 'none' };
    if (r.error || r.skipped) r = url ? await ask({ type: 'check', url, now }) : { error: 'unreadable' };
    if (r.error) {                                 // Site refused a second download: read the pixels instead
      if (!img.complete) await new Promise(ok => { for (const t of ['load', 'error']) img.addEventListener(t, ok, { once: true }); });
      const d = drawn(img, img.naturalWidth, img.naturalHeight);
      if (d) r = await ask({ type: 'check', url: d, frame: true, now });
    }
    finish(img, s, r);
  }
  const toData = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
  function drawn(el, w, h) {
    try {
      const k = Math.min(1, 440 / Math.min(w, h)), c = document.createElement('canvas');
      c.width = Math.min(2000, Math.round(w * k)); c.height = Math.min(2000, Math.round(h * k));
      c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.95);
    } catch { return null; }                       // Protected by the other site
  }

  /* ---------- videos ---------- */
  function video(v) {
    if (exempt(v)) { set(v, 'ok'); return; }
    const key = v.currentSrc || v.src || v.poster || 'none';
    let s = state.get(v);
    if (!s) { s = fresh(v, key); near.observe(v); }
    if (!s.head && /^https?:/i.test(v.currentSrc)) {        // origin data at the start of the file
      s.head = true;
      ask({ type: 'check', url: v.currentSrc, video: true }).then(r => { if (state.get(v) === s && r.reason) { s.meta = r.reason; s.done = true; decide(v); } });
    }
    if (v.readyState >= 2) sample(v);
  }
  async function checkPoster(v) {
    const s = state.get(v); if (!s || !v.poster || v.readyState >= 2 || s.done) return;
    patience(v, s);
    const r = await ask({ type: 'check', url: v.poster });
    if (state.get(v) !== s || s.scores.length) return;
    finish(v, s, r);
  }
  async function sample(v) {
    const s = state.get(v);
    if (!s || s.busy || s.scores.length >= SAMPLES || s.unreadable || !v.videoWidth || !active() || !cfg.videos) return;
    const now = performance.now(); if (now - (s.last ?? -1e9) < SAMPLE_GAP * (s.scores.length < 3 ? 1 : s.scores.length < 6 ? 3 : 10)) return;
    if (s.scores.length && v.currentTime === s.at) return;
    const r = v.getBoundingClientRect();
    if (r.width < 100 || r.height < 100) { if (!s.done) set(v, 'ok'); return; }
    s.busy = true; s.last = now; s.at = v.currentTime; s.tried = (s.tried || 0) + 1; patience(v, s);
    try {
      const url = drawn(v, v.videoWidth, v.videoHeight);
      if (!url) { s.unreadable = true; if (v.poster && !s.done) { finish(v, s, await ask({ type: 'check', url: v.poster })); } else { s.done = true; decide(v); } return; }
      const a = await ask({ type: 'check', url, frame: true, now: true });
      if (state.get(v) !== s) return;
      if (a.skipped || a.error) { if (s.done) return;
        if (s.tried >= 3 || a.error) { s.done = true; decide(v); }       // still blank: nothing to hide yet
        else setTimeout(() => { if (state.get(v) === s) sample(v); }, SAMPLE_GAP + 20);
        return;
      }
      s.scores.push(a.p);
      // Average of the most suspicious half: AI traces come and go, but one odd frame must not decide.
      const top = s.scores.toSorted((x, y) => y - x).slice(0, Math.ceil(s.scores.length / 2));
      s.p = top.reduce((x, y) => x + y, 0) / top.length;
      s.done = true; clearTimeout(s.timer); decide(v);
    } finally { s.busy = false; }
  }

  /* ---------- labels and text ---------- */
  const POST = 'article,[role="article"],shreddit-post,[data-testid="tweet"],[data-urn*="activity"],[data-e2e="recommend-list-item-container"],[data-pagelet^="FeedUnit"],figure';
  const IGNORE = 'nav,form,select,textarea,input,script,style,noscript,code,pre,[contenteditable=""],[contenteditable="true"],[role="textbox"],[role="navigation"],[role="menu"],[role="tablist"],[role="search"]';
  const big = el => {
    if (el.tagName === 'VIDEO') return true;
    const r = el.getBoundingClientRect(); return r.width >= 100 && r.height >= 100;
  };
  function labelled(el) {
    const t = (el.textContent || '').trim();
    if (R.label(t) || (social && R.socialLabel(t))) return `Labelled “${t.slice(0, 40)}”`;
    if (R.tag(t)) return `Tagged ${t}`;
    if (el.matches('figcaption,[class*="caption" i]') && R.caption(t)) return 'Caption says it is AI-generated';
    return null;
  }
  function mediaFor(el) {
    if (/(^|\.)youtube\.com$/.test(location.hostname) && !el.closest('ytd-rich-item-renderer,ytd-comment-thread-renderer,ytd-video-renderer')) {
      const v = [...document.querySelectorAll('ytd-watch-flexy video.html5-main-video,ytd-reel-video-renderer[is-active] video,ytd-shorts video')].filter(big);
      if (v.length) return v;
    }
    const post = el.closest(POST);
    if (post) { const m = mediaIn(post).filter(big); if (m.length) return m; }
    for (let p = el.parentElement, i = 0; p && p !== document.body && i < (social ? 18 : 8); p = p.parentElement, i++) {
      const m = mediaIn(p).filter(big);
      if (m.length) return m.length <= 4 ? m : [];
    }
    return [];
  }
  function applyLabels() {
    for (const [el] of labels) {
      const why = el.isConnected && labelled(el);
      if (!why) { labels.delete(el); continue; }
      for (const m of mediaFor(el)) {
        const s = state.get(m); if (!s || s.label) continue;
        s.label = why; decide(m);
      }
    }
  }
  function markText(el, why) {
    if (wanted.get(el)?.['data-aiblur-text']) return;
    mark(el, 'data-aiblur-text', 'ai'); state.set(el, { why, text: true }); blurred.add(el);
  }
  const BLOCK = 'p,li,blockquote,dd,td,h1,h2,h3,h4,[data-testid="tweetText"],[dir="auto"]';
  function scanText(node) {
    const base = node.nodeType === 1 ? node : node.parentElement; if (!base) return;
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), seen = new Set();
    const chat = R.chatHost(host);
    for (let t = node.nodeType === 3 ? node : walk.nextNode(); t; t = walk.nextNode()) {
      const p = t.parentElement, v = t.data;
      if (!p || v.length < 3 || seen.has(p)) continue;
      const short = v.length < 70, mayLabel = short && R.mayLabel(v);
      const mayText = !chat && v.length > 18;
      if (!mayLabel && !mayText) continue;
      seen.add(p);
      if (p.closest(IGNORE)) continue;
      const cap = p.closest('figcaption,[class*="caption" i]');
      for (const c of mayLabel ? [p, p.parentElement] : []) if (c && labelled(c)) { labels.set(c, 1); break; }
      if (cap && labelled(cap)) labels.set(cap, 1);
      if (!mayText) continue;
      const block = p.closest(BLOCK) || p, whole = block.textContent;
      if (whole.length > 6000 || block.querySelector('img,video,p')) continue;
      if (R.giveaway(whole)) markText(block, 'Contains leftover chatbot text');
      else if (R.leftoverFormatting(whole) && [...block.querySelectorAll('a[href]')].some(a => R.linkTrace(a.href))) markText(block, 'Pasted from a chatbot');
      else if (R.disclosure(whole)) {
        const art = block.closest('article,[role="article"],main');
        (art ? [...art.querySelectorAll('p')] : [block]).forEach(x => markText(x, 'The page says this text is AI-generated'));
      }
    }
  }
  const pendingScan = new Set(); let scanTimer = 0;
  function scanSoon(node) {
    if (node) pendingScan.add(node);
    scanTimer ||= setTimeout(() => {
      scanTimer = 0;
      const nodes = [...pendingScan]; pendingScan.clear();
      if (!active()) return;
      for (const n of nodes) if (n.isConnected && !nodes.some(o => o !== n && o.contains(n))) scanText(n);
      readPageCode(); readBio(); applyLabels(); if (social) allMedia().forEach(m => decide(m)); // names often appear after the picture
      refreshSoon();
    }, 60);
  }

  /* ---------- "why" badge and reveal ---------- */
  let layer, shadow, raf = 0;
  function refreshSoon() { raf ||= requestAnimationFrame(() => { raf = 0; refreshBadges(); }); }
  function shownOff(el) {
    return el.tagName === 'IMG' ? !cfg.images : el.tagName === 'VIDEO' ? !cfg.videos : !cfg.text;
  }
  // True when something unrelated (a dialog, a menu) covers el at this point.
  // A link or overlay belonging to the same card does not count as covering it.
  function covered(el, x, y) {
    el = outer(el);
    const t = document.elementsFromPoint(x, y).find(e => e !== layer);
    if (!t) return true;
    if (t === el || t.contains(el) || el.contains(t)) return false;
    let p = el.parentElement; while (p && !p.contains(t)) p = p.parentElement;
    if (!p || p === document.body || p === root) return true;
    const a = p.getBoundingClientRect(), b = el.getBoundingClientRect();
    return a.width * a.height > 4 * b.width * b.height;
  }
  let lastCount = -1, hover = null, menu = null;
  const busy = () => blurred.size || tagged.size || hover || menu;
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const press = (b, fn) => b.addEventListener('click', e => { if (!e.isTrusted) return; e.preventDefault(); e.stopPropagation(); fn(); });
  function makeLayer() {
    layer = document.createElement('aiblur-badges');
    layer.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483646';
    shadow = layer.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `<style>
      .w{position:fixed;display:flex;gap:4px;align-items:flex-start}
      button,.t{all:initial;box-sizing:border-box;padding:6px 10px;border-radius:8px;background:#16181d;color:#fff;font:500 12px/1.35 system-ui,sans-serif;box-shadow:0 1px 4px #0006}
      button{pointer-events:auto;cursor:pointer} button:hover{background:#2b2f38} button:focus-visible{outline:3px solid #7cb7ff;outline-offset:2px}
      .t{padding:4px 8px;background:#16181dd9} b{font-weight:700;text-decoration:underline;text-underline-offset:2px} .s span{display:none}
      .m{flex:none;padding:4px 9px;font-weight:700} [hidden]{display:none!important}
      .menu{position:fixed;width:230px;box-sizing:border-box;padding:6px;border-radius:10px;background:#16181d;color:#fff;font:500 13px/1.4 system-ui,sans-serif;box-shadow:0 4px 18px #0009;pointer-events:auto}
      .menu p{margin:4px 8px 6px;font-size:12px;color:#b9c0cc;overflow-wrap:anywhere} .menu button{display:block;width:100%;font-size:13px;box-shadow:none;padding:8px}
    </style>`;
  }
  function closeMenu() { menu?.box.remove(); menu = null; refreshSoon(); }
  function openMenu(el, who, near) {
    if (menu) { closeMenu(); return; }
    const box = make('div', 'menu'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'AI Blur choices for @' + who);
    box.append(make('p', '', '@' + who));
    const now = mine.get(who);
    for (const [choice, text] of [['blur', 'Always blur this account'], ['show', 'Never blur this account'], ['auto', 'Decide automatically']]) {
      if (choice === 'auto' ? !now : choice === now) continue;
      const b = make('button', '', text); box.append(b);
      press(b, async () => {
        closeMenu();
        const r = await ask({ type: 'account', who, choice }); if (r.error) return;
        for (const m of allMedia()) { const s = state.get(m); if (s && author(m) === who) s.revealed = false; }
        loadSettings();
      });
    }
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); near.focus(); } });
    menu = { box, el }; shadow.append(box);
    const r = near.getBoundingClientRect(), h = box.offsetHeight;
    box.style.left = Math.max(4, Math.min(innerWidth - 234, r.left)) + 'px';
    box.style.top = (r.bottom + 4 + h > innerHeight ? Math.max(4, r.top - h - 4) : r.bottom + 4) + 'px';
    box.querySelector('button').focus({ preventScroll: true });
  }
  function makeBadge(el) {
    const w = make('div', 'w'), show = make('button'), tag = make('div', 't', 'Might be AI'), more = make('button', 'm', '⋯');
    show.append(make('span'), make('b', '', 'Show'));
    press(show, () => reveal(el)); press(more, () => { const who = author(el); if (who) openMenu(el, who, more); });
    w.append(show, tag, more); shadow.append(w);
    return { w, show, tag, more };
  }
  function refreshBadges() {
    let n = 0;
    for (const set of [blurred, tagged]) for (const el of set) {
      if (!el.isConnected) { set.delete(el); continue; }
      if (set === blurred && active() && !shownOff(el)) n++;
    }
    if (hover && !hover.isConnected) hover = null;
    if (menu && !menu.el.isConnected) { menu.box.remove(); menu = null; }
    if (n !== lastCount && (n || lastCount > 0 || window === top)) { lastCount = n; ask({ type: 'count', n }); }
    const items = active() ? new Set([...blurred, ...tagged]) : new Set(); if (active() && hover) items.add(hover);
    if (items.size && !layer) makeLayer();
    if (layer && !layer.isConnected) root.append(layer);
    const keep = new Set();
    for (const el of items) {
      if (shownOff(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 14 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
      if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) continue;
      const mid = (a, b, max) => (Math.max(0, a) + Math.min(max, b)) / 2;
      if (covered(el, mid(r.left, r.right, innerWidth), mid(r.top, r.bottom, innerHeight)) ||
          covered(el, Math.max(1, r.left + 12), Math.max(1, Math.min(r.top + 12, r.bottom - 2)))) continue;
      if (el.tagName === 'IMG' && allVideos.length && items.has(twin(el))) continue;      // one badge per pair
      const isBlurred = blurred.has(el), isTagged = tagged.has(el);
      const who = social && r.width >= 120 && r.height >= 100 && state.has(el) && !state.get(el).text && window === top ? author(el) : '';
      if (!isBlurred && !who && !(isTagged && r.width >= 100 && r.height >= 60)) continue;
      keep.add(el);
      let b = badges.get(el); if (!b) badges.set(el, b = makeBadge(el));
      const why = state.get(el)?.why || 'AI-generated';
      if (isBlurred && b.why !== why) { b.why = why; b.show.firstChild.textContent = why + ' · '; b.show.setAttribute('aria-label', why + '. Show it'); b.show.title = why; }
      b.show.hidden = !isBlurred; b.tag.hidden = !isTagged; b.more.hidden = !who;
      if (who && b.who !== who) { b.who = who; b.more.setAttribute('aria-label', b.more.title = 'AI Blur: choices for @' + who); }
      b.show.className = r.width < 200 ? 's' : '';
      b.w.style.left = Math.max(4, r.left + 8) + 'px';
      b.w.style.top = Math.max(4, r.height < 50 ? r.top + r.height / 2 - 14 : r.top + (site === 'instagram' && r.height >= 400 && el.closest('article') ? 64 : 8)) + 'px'; // Instagram writes the name there
      b.w.style.maxWidth = Math.max(60, Math.min(300, r.width - 16)) + 'px';
    }
    for (const [el, b] of badges) if (!keep.has(el)) { b.w.remove(); badges.delete(el); }
  }
  // On social sites every picture offers the account choices while the pointer is on it, so missed AI can be reported in one place.
  function pointed(e) {
    if (e.target === layer || !active()) return;
    const el = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches('img,video')) || null;
    if (el !== hover) { hover = el; refreshSoon(); }
  }
  function reveal(el) {
    const s = state.get(el); if (s) s.revealed = true;
    if (s?.text) { mark(el, 'data-aiblur-text', 'shown'); blurred.delete(el); refreshSoon(); }
    else for (const x of [el, twin(el)]) { const y = x && state.get(x); if (y) { y.revealed = true; set(x, 'shown'); } }
  }
  // A click anywhere on blurred content reveals it, even when a link or overlay sits on top.
  function clicked(e) {
    if (!e.isTrusted || !blurred.size || !active() || e.target === layer || menu || (e.type === 'click' && e.detail === 0)) return;
    const { clientX: x, clientY: y } = e;
    const el = [...blurred].find(b => {
      const r = b.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && !shownOff(b) && !covered(b, x, y);
    });
    if (!el) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'click') reveal(el);
  }

  /* ---------- start ---------- */
  const each = (n, fn) => { if (n.nodeType !== 1) return; if (n.matches('img,video')) fn(n); n.querySelectorAll?.('img,video').forEach(fn); };
  function watch(target) {
    new MutationObserver(ms => {
      if (!active()) return;
      for (const m of ms) {
        if (m.type === 'attributes' && m.attributeName.startsWith('data-aiblur')) { guard(m.target, m.attributeName); continue; }
        if (m.type === 'attributes') { const t = m.target; if (t.matches('img,video')) t.tagName === 'IMG' ? image(t) : video(t); continue; }
        if (m.type === 'characterData') { scanSoon(m.target); continue; }
        m.addedNodes.forEach(n => { if (n === layer) return; each(n, media); if (n.nodeType === 1) findHosts(n); if (n.nodeType === 1 || n.nodeType === 3) scanSoon(n); });
        if (m.removedNodes.length && busy()) refreshSoon();
      }
    }).observe(target, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'srcset', 'poster', 'data-aiblur', 'data-aiblur-text', 'data-aiblur-off', 'data-aiblur-noimg', 'data-aiblur-novid', 'data-aiblur-notext', 'data-aiblur-nowait'] });
  }
  function listen(target) {
    const on = (t, fn, where = target) => where.addEventListener(t, fn, { capture: true, passive: !/click|down|up/.test(t) });
    on('load', e => { if (e.target.tagName === 'IMG') { image(e.target); if (labels.size) scanSoon(); } });
    on('error', e => { if (e.target.tagName === 'IMG') set(e.target, 'ok'); });
    for (const t of ['loadeddata', 'playing', 'timeupdate', 'seeked']) on(t, e => { if (e.target.tagName === 'VIDEO' && active()) video(e.target); });
    on('emptied', e => { if (e.target.tagName === 'VIDEO') { fresh(e.target, ''); near.observe(e.target); if (labels.size) scanSoon(); } });
  }
  function start() {
    started = true;
    ask({ type: 'warm' });
    watch(document); listen(document);
    const on = (t, fn) => window.addEventListener(t, fn, { capture: true, passive: !/click|down|up/.test(t) });
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) on(t, clicked);
    on('pointerdown', e => { if (menu && e.target !== layer) closeMenu(); });
    if (social) on('pointerover', pointed);
    on('scroll', () => { if (menu) closeMenu(); if (busy()) refreshSoon(); });
    on('resize', () => busy() && refreshSoon());
    setInterval(() => { if (document.hidden) return; if (hosts.size) retryHosts(); if (busy()) refreshSoon(); }, 500);
    each(root, media); findHosts(root); scanSoon(document.body || root);
  }
})();
