// The one place that decides which addresses the extension may load, and for whom.
globalThis.AIBlurPolicy = (() => {
  const MAX_URL = 8192, MAX_DATA = 30e6;
  // Home routers, office servers and this computer. new URL() has already turned tricks such as
  // http://2130706433/ into 127.0.0.1. All bare IPv6 addresses are refused.
  function isPrivate(host) {
    host = host.toLowerCase().replace(/\.$/, '');
    if (host.startsWith('[') || !host.includes('.')) return true;
    if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|home\.arpa)$/.test(host)) return true;
    if (/(^|\.)(fritz\.box|easy\.box|speedport\.ip|routerlogin\.(net|com)|tplinkwifi\.net|router\.asus\.com)$/.test(host)) return true; // common router names
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host); if (!m) return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  // Returns a safe address, or null to refuse. pageOrigin is what Chrome reports, not what the page claims.
  function vet(url, pageOrigin) {
    if (typeof url !== 'string') return null;
    if (/^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp)[;,]/i.test(url)) return url.length <= MAX_DATA ? url : null;
    if (url.length > MAX_URL) return null;
    let u; try { u = new URL(url); } catch { return null; }
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password) return null;
    if (/(^|\.)(linkedin|licdn)\.com\.?$/.test(u.hostname)) return null; // LinkedIn's rules: load nothing from it
    if (isPrivate(u.hostname) && u.origin !== pageOrigin) return null;
    if (u.protocol === 'http:' && /^https:/.test(pageOrigin || '')) { if (u.port) return null; u.protocol = 'https:'; }
    u.hash = '';
    return u.href;
  }
  return { vet, isPrivate };
})();
if (typeof module !== 'undefined') module.exports = globalThis.AIBlurPolicy;
