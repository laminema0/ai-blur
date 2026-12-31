// Pure rules shared by the content script and the tests. No network, no page access.
globalThis.AIBlurRules = (() => {
  // Hosts that serve (almost) only generated media.
  const AI_HOSTS = ['cdn.midjourney.com', 'image.civitai.com', 'oaidalleapiprodscus.blob.core.windows.net',
    'videos.openai.com', 'cdn.leonardo.ai', 'images.nightcafe.studio', 'image.lexica.art', 'ideogram.ai',
    'images.playground.com', 'cdn.openart.ai', 'image.pollinations.ai'];
  // Text made by AI is the whole point of these sites, so never blur text there.
  const CHAT_HOSTS = ['chatgpt.com', 'claude.ai', 'gemini.google.com', 'copilot.microsoft.com', 'perplexity.ai',
    'chat.deepseek.com', 'grok.com', 'chat.mistral.ai', 'poe.com'];

  const hostIn = (host, list) => list.some(h => host === h || host.endsWith('.' + h));

  // Whole-text labels that sites and creators attach to a post.
  const LABEL = new RegExp('^\\W*(?:' + [
    'ai info', 'ai[- ]generated(?: (?:content|image|video|media|photo|art|picture|profile|account))?',
    '(?:made|created|generated|edited or created|created or edited) (?:with|by|using) (?:generative )?ai',
    '(?:creator|author) label+ed as ai[- ]generated', 'ai[- ]modified', 'altered or synthetic content',
    'contains ai[- ]generated (?:content|media)', '(?:this )?(?:image|video|photo|picture|content) (?:is|was) (?:ai[- ]generated|generated (?:by|with|using) ai)',
    'synthetic media', '(?:made|created|generated) (?:with|by|using) (?:grok(?: imagine)?|midjourney|dall[-·. ]?e(?: ?[23])?|chatgpt|sora|veo(?: ?\\d)?|gemini|nano banana(?: \\w+)?|meta ai|imagine with meta ai|adobe firefly|stable diffusion)'
  ].join('|') + ')\\W*$', 'i');

  // The same labels in other languages.
  const LABEL_INTL = new RegExp('^[\\s·•*✨]*(?:' + [
    'ki[- ]?(?:info|infos|generiert(?:e[rsn]?)?(?: (?:inhalte?|bild(?:er)?|videos?|medien|profil|konto))?|erstellt|bearbeitet|modifiziert)', '(?:mit|von|durch|mithilfe von|mit hilfe von) (?:einer )?ki (?:erstellt|generiert|erzeugt|gemacht|bearbeitet)(?:es bild|er inhalt)?',
    '(?:vom ersteller |von der erstellerin |vom creator )?als ki[- ]generiert gekennzeichnet', 'veränderte oder synthetische inhalte',
    '(?:généré|créé|réalisé|fait)e?s? (?:par|avec|à l[’\']aide de) (?:l[’\'])?ia', 'infos? (?:sur l[’\'])?ia', '(?:contenu|image|vidéo) générée? par (?:l[’\'])?ia',
    '(?:generad|cread|hech)[oa]s? (?:con|por|mediante) (?:la )?ia', 'informaci[oó]n (?:de|sobre) (?:la )?ia', '(?:contenido|imagen|v[ií]deo) generad[oa] (?:con|por) ia',
    '(?:gerad|criad|feit)[oa]s? (?:com|por) (?:a )?ia', '(?:generat|creat|realizzat)[oaie] (?:con|da|dall[’\']) ?(?:l[’\'])?ia', '(?:gemaakt|gegenereerd) (?:met|door) ai',
    'yapay zek[aâ] (?:ile|tarafından) (?:oluşturuldu|üretildi|yapıldı)', '(?:wygenerowan[eoya]|stworzon[eoya]) (?:przez|z pomocą|za pomocą) (?:ai|si)',
    '(?:создано|сгенерировано) (?:с помощью |при помощи )?(?:ии|нейросет(?:и|ью))',
    '(?:ساخته|تولید|ایجاد)[\\s\u200c]*شده (?:با|توسط|به وسیله) هوش مصنوعی', '(?:تم إنشاؤه|تم إنشاؤها|مُنشأ|أُنشئ) (?:بواسطة|باستخدام) الذكاء الاصطناعي',
    'ai ?(?:生成|で作成|で生成|作成|により生成)(?:内容|コンテンツ|图片|视频|画像|動画)?', '(?:由|使用) ?ai ?(?:生成|制作|創作|创作)', 'ai(?:로| )? ?(?:생성|제작)(?:됨|된 콘텐츠| 콘텐츠)?'
  ].join('|') + ')[\\s.!·]*$', 'iu');
  // Instagram's current label. Too general to trust on other sites, where it may be a menu entry.
  const SOCIAL_LABEL = /^[\s·•]*(?:ai[- ]content|ki[- ]inhalte?|contenus? (?:d[’'])?ia|contenidos? (?:de |con )?ia|conte[uú]dos? (?:de |com )?ia|contenut[oi] (?:di |con )?ia|ai[- ]inhoud|yapay zek[aâ] içeriği|محتوای (?:هوش مصنوعی|ai)|محتوى (?:ال)?ذكاء (?:ال)?اصطناعي|ai ?(?:コンテンツ|内容|콘텐츠))[\s·•]*$/iu;
  const MAY_LABEL = /ai|\bki\b|\bia\b|ki-|gener|synthe|journey|diffusion|dalle|sora|grok|veo|yapay|ии|нейро|هوش|الذكاء|si\b/i;

  const TAG = /^#(?:ai_?art|ai_?generated|ai_?artwork|ai_?artcommunity|ai_?videos?|ai_?images?|ai_?generated_?(?:art|images?|videos?|content)|ai_?photography|midjourney(?:art|ai)?|stable_?diffusion(?:art)?|dalle[23]?|ai_?creation|aiイラスト|ai絵|sora2(?:ai)?|soraai|aigc|ai_?influencer|ai_?model|ai_?girls?|ai_?fashion|ai_?artists?|ai_?creator|virtual_?influencer|ia_?influencer|influencer_?ia|ki_?kunst|ki_?generiert)$/i;

  // Accounts that call themselves AI accounts, such as "ai.art.daily" or "midjourney".
  const ACCOUNT = /(?:^|[._-])(?:ai[._-]?(?:arts?|artists?|artworks?|models?|girls?|influencers?|generated|creations?|images?|photos?|photography|videos?|films?)|(?:midjourney|stablediffusion)(?:art|ai|gallery)?)(?:[._-]|\d|$)/i;
  const SITES = { 'instagram.com': 'instagram', 'threads.net': 'threads', 'threads.com': 'threads', 'tiktok.com': 'tiktok', 'x.com': 'x', 'twitter.com': 'x' };
  const siteName = host => { const h = Object.keys(SITES).find(s => hostIn(host, [s])); return h ? SITES[h] : ''; };
  const HANDLE = /^[a-z0-9_.]{1,40}$/;
  const NOT_PEOPLE = /^(?:explore|reels?|p|tv|stories|direct|accounts|home|search|i|tags?|foryou|following|friends|live|settings|notifications|messages|hashtag|discover|upload|about|legal|music|video|intent|login)$/i;
  const handleOf = path => { const h = /^\/(?:stories\/)?@?([\w.]{2,40})(?:[/?#]|$)/.exec(path)?.[1] || ''; return NOT_PEOPLE.test(h) ? '' : h.toLowerCase(); };
  // Profiles that say in their own description that they post AI pictures. Subjects such as "AI news" do not count.
  const BIO = new RegExp('(?<![\\p{L}\\d_#@.])(?:' + [
    'ai[- ]?(?:generated|assisted art|artists?|art(?:works?)?|creations?|influencers?|photograph(?:y|er)|film-?makers?|imagery|girl(?:friend)?|fashion|visuals|muse)',
    '(?:virtual|digital|artificial) (?:influencer|supermodel|girl|human being)', 'virtual (?:model|human)', '(?:generative|synthetic) (?:ai )?(?:art(?:ist)?|photography)',
    '(?:made|created|generated) (?:with|by|using) (?:ai|midjourney|stable diffusion)', 'midjourney (?:art(?:ist)?|creations?|creator)',
    '(?:profil|perfil|profilo) (?:généré|generado|gerado|generato) (?:par|con|por|da|dall[’\'])[ ]?(?:l[’\'])?ia',
    'ki[- ](?:künstler(?:in)?|kunst|generiert\\p{L}*|influencer(?:in)?|bilder|fotografie|model)', '(?:arte|artista|influencers?|modelo|imágenes|fotografía|art|artiste|images) (?:(?:con|de|par|hech[oa] con|générées par) )?(?:la |l[’\'])?ia',
    '(?:هنر|هنرمند|تصاویر|عکس(?:[\\s\u200c]*های)?|مدل) (?:با )?هوش مصنوعی'
  ].join('|') + ')(?![\\p{L}\\d_])', 'iu');
  const AGAINST = /(?:\b(?:no|not|never|non|anti|without|against|zero|stop|hate|isn['’]?t|don['’]?t|kein[e]?|nicht|ohne|gegen|sin|sans|pas|contra|contre)\b|بدون|ضد|🚫|❌)[^.\n]{0,24}$/iu;
  const aiBio = s => s.split(/[\n•|]+/).some(line => { const m = BIO.exec(line); return !!m && !AGAINST.test(line.slice(0, m.index)) && !/^\W*(?:free|detect|is (?:theft|not)|🚫|❌)/iu.test(line.slice(m.index + m[0].length)); });

  // Captions and alt text: "Image generated by Midjourney".
  // Characters publicly presented as virtual or AI, checked by hand in December 2026. No real people.
  const KNOWN = new Set(['fit_aitana', 'soy_aria_cruz', 'shudu.gram', 'imma.gram', 'lilmiquela', 'bermudaisbae', 'blawko22', 'noonoouri', 'kyraonig', 'naina_avtr', 'kenza.layli', 'millasofiafin', 'rozy.gram', 'midjourney'].map(h => 'instagram/' + h));
  const TOOLS = '(?:ai|artificial intelligence|midjourney|dall[-·. ]?e(?: ?[23])?|stable diffusion|adobe firefly|firefly|chatgpt|gpt-4o|gemini|imagen|nano banana|sora|veo|flux|grok|leonardo\\.?ai)';
  const NOT = "(?:not|n't|never|isn’t|wasn’t)\\s+(?:an?\\s+)?";
  const CAPTION = new RegExp(`\\b(?:(?:generated|created|made|produced) (?:by|with|using|via|in|through) ${TOOLS}\\b|ai[- ]generated (?:image|photo|picture|illustration|art|artwork|video|portrait|render)\\b)|^\\W*(?:image|photo|illustration|credit|source)s?\\s*:\\s*(?:midjourney|dall[-·. ]?e|stable diffusion)\\b`, 'i');
  const caption = s => !!s && s.length < 600 && CAPTION.test(s) && !new RegExp(NOT + '(?:ai|generated|created|made)', 'i').test(s);

  // Phrases left in by accident when chatbot output is pasted.
  const GIVEAWAY = [
    /\bas an ai (?:language )?model,? (?:i|my)\b/i,
    /\bas a large language model,? (?:i|my)\b/i,
    /\bas of my (?:last|latest) (?:knowledge )?(?:update|cutoff|training)\b/i,
    /\bmy knowledge cut-?off (?:is|was|date)\b/i,
    /\bi(?:'|’)?m sorry,? but i can(?:'|’|no)t (?:fulfill|assist with|help with) (?:that|this)(?: request)?\b/i,
    /contentReference\[oaicite:|:contentReference|\boaicite:\d|\bturn\d+(?:search|view|news|image)\d+\b/,
    /\bals (?:ein )?(?:ki[- ]?(?:sprach)?modell|ki-assistent|künstliche intelligenz),? (?:kann|habe|bin|darf|besitze) ich\b/i,
    /\bmein wissensstand (?:reicht|endet) (?:nur )?(?:bis|im|mit)\b/i,
    /\ben tant qu(?:e |[’'])(?:modèle de langage|ia|intelligence artificielle),? je\b/i, /\bcomo (?:un )?modelo de lenguaje(?: de ia)?,? (?:no|yo)\b/i,
    /به[\s\u200c]*عنوان یک (?:مدل زبانی|هوش مصنوعی|دستیار هوش مصنوعی)/, /(?:کنموذج لغوي|بصفتي نموذج|كنموذج لغوي)/, /как (?:языковая модель|искусственный интеллект),? я/i,
    /^(?:certainly|sure|absolutely)[!,.] here(?:'|’)?s? (?:is |are )?(?:a|an|the|your|some) (?:\w+[ -]){0,5}(?:version|draft|rewrite|article|post|response|summary|description|caption|paragraph|essay|email|review)\b/i
  ];
  const DISCLOSURE = /\bthis (?:article|post|story|text|page|content|summary|answer|review) (?:was|is|has been) (?:(?:entirely|fully|automatically|partially) )?(?:ai[- ]generated|(?:generated|written|created|produced) (?:by|with|using) (?:generative )?(?:ai|artificial intelligence|chatgpt|an? ai|a large language model))\b/i;

  const DISCLOSURE_INTL = [
    /\bdiese[rs]? (?:artikel|text|beitrag|inhalt|seite|zusammenfassung) (?:wurde|ist) (?:\S+ ){0,4}?(?:ki|künstlicher intelligenz|chatgpt)[- ](?:erstellt|generiert|verfasst|geschrieben|erzeugt|übersetzt)/i,
    /\bcet(?:te)? (?:article|texte|page|contenu) a été (?:généré|rédigé|écrit|créé)e? (?:par|avec) (?:l[’']|une )?(?:ia|intelligence artificielle|chatgpt)/i,
    /\beste (?:art[ií]culo|texto|contenido) (?:ha sido|fue) (?:generado|escrito|creado|redactado) (?:por|con) (?:la |una )?(?:ia|inteligencia artificial|chatgpt)/i,
    /این (?:متن|مقاله|مطلب|نوشته|محتوا) (?:توسط|با کمک|با استفاده از|با) (?:هوش مصنوعی|چت[\s\u200c]*جی[\s\u200c]*پی[\s\u200c]*تی) (?:نوشته|تولید|تهیه|ایجاد)/
  ];
  // Traces left by copying from a chatbot. Either one alone proves nothing, so both must be present:
  // a link the chatbot tagged, and its formatting symbols left in the text.
  const LINK_TRACE = /[?&]utm_source=(?:chatgpt\.com|openai|copilot\.com|perplexity(?:\.ai)?|claude\.ai|gemini)/i;

  // A quoted phrase is someone talking about AI text, not AI text.
  function giveaway(s) {
    for (const r of GIVEAWAY) {
      const m = r.exec(s);
      if (m && !/["„‚‹“”'‘«`]\s*(?:\w+[,!.]?\s+){0,4}$/.test(s.slice(Math.max(0, m.index - 40), m.index))) return true;
    }
    return false;
  }

  // Chance the model must report before something is blurred.
  const LEVELS = { relaxed: 0.92, balanced: 0.75, strict: 0.42 };
  // Sites whose rules forbid extensions that change how their pages look. Off there unless the user turns it on.
  const OFF_BY_DEFAULT = ['linkedin.com'];
  const offByDefault = host => OFF_BY_DEFAULT.find(h => hostIn(host, [h])) || null;
  const siteOff = (host, v) => {
    const d = offByDefault(host);
    return (Array.isArray(v.offSites) && v.offSites.includes(host)) || (!!d && !(Array.isArray(v.allowSites) && v.allowSites.includes(d)));
  };
  const DEFAULTS = { enabled: true, images: true, videos: true, text: true, wait: true, level: 'balanced', guess: 'tag', offSites: [], allowSites: [], accounts: {} };
  const GUESS = ['tag', 'blur', 'off']; // what to do when only the picture model thinks so

  return {
    LEVELS, GUESS, DEFAULTS, offByDefault, siteOff, giveaway, caption,
    label: s => s.length < 70 && (LABEL.test(s.trim()) || LABEL_INTL.test(s.trim())),
    socialLabel: s => s.length < 50 && SOCIAL_LABEL.test(s), mayLabel: s => MAY_LABEL.test(s), linkTrace: h => LINK_TRACE.test(h),
    leftoverFormatting: s => (s.match(/\*\*[^*\n]{2,80}\*\*|(?:^|\n)#{2,4} \S/g) || []).length >= 2,
    tagIn: s => !!s && (s.match(/#[\p{L}\d_]+/gu) || []).some(t => TAG.test(t)),
    siteName, goodHandle: h => typeof h === 'string' && HANDLE.test(h), known: (site, who) => KNOWN.has(site + '/' + who), aiAccount: path => ACCOUNT.test(handleOf(path)), handleOf, aiBio,
    tag: s => s.length < 40 && TAG.test(s.trim()),
    disclosure: s => s.length < 600 && (DISCLOSURE.test(s) || DISCLOSURE_INTL.some(r => r.test(s))),
    aiHost: h => hostIn(h, AI_HOSTS), chatHost: h => hostIn(h, CHAT_HOSTS)
  };
})();
if (typeof module !== 'undefined') module.exports = globalThis.AIBlurRules;
