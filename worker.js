/**
 * ============================================================================
 * Mind Log — Cloudflare Worker API (Mode B: Cloudflare D1 + Worker)
 * ============================================================================
 * Binding yang diperlukan di Cloudflare Dashboard / wrangler.toml:
 *   - D1 Database binding: DB
 *   - Secret (Environment Variable): ADMIN_SECRET (password/token admin Anda)
 *   - Opsional Variable: ALLOWED_ORIGIN (misal: "https://catatan.domainanda.com"
 *     atau "*" untuk tahap uji coba awal)
 *   - Opsional Variable: SITE_BASE_URL (untuk /sitemap.xml dan /robots.txt)
 *   - Opsional Variable: ADSENSE_PUBLISHER_ID (misal: "ca-pub-1234567890123456" untuk /ads.txt)
 * ============================================================================
 */

const WORKER_SCRIPT_VERSION = '2026-12-16.shopee-d1-autobootstrap-v14';
const STATS_RETENTION_DAYS = 30;
const TAG_INDEX_MIN_NOTES = 3;

const MAX_IMAGE_BYTES = 550 * 1024; // Batas aman ukuran gambar Base64 di row D1 (~550 KB)
const MAX_NOTE_PAYLOAD_BYTES = 1024 * 1024; // 1 MB max body JSON
const MAX_CONFIG_PAYLOAD_BYTES = 256 * 1024; // 256 KB max body untuk config tampilan, 10 slot hero promo, banner rotator & situs
const MAX_SHOPEE_BULK_PAYLOAD_BYTES = 1024 * 1024; // 1 MB max body impor massal <= 2000 produk Shopee
const MAX_COMMENT_PAYLOAD_BYTES = 16 * 1024; // 16 KB max body komentar pembaca
const MAX_SMALL_PAYLOAD_BYTES = 4096; // 4 KB max body untuk auth/track

const MAX_D1_SHOPEE_CATALOG = 2000;
const SHOPEE_HOT_POOL_LIMIT = 70;
const SHOPEE_HOT_POOL_POPULAR_NOTES = 50;
const SHOPEE_HOT_POOL_RECENT_NOTES = 20;
const SHOPEE_HOT_POOL_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam cache snapshot Hot Pool

// Pengaturan Anti-Brute-Force Bertingkat (Exact IP + Subnet IPv6 /64 & IPv4 /24 + Global Circuit Breaker)
const AUTH_POLICY_IP = {
  decayMs: 24 * 60 * 60 * 1000, // 24 jam retensi hitungan gagal per IP
  t1At: 5,
  t2At: 6,
  t3At: 10,
  t4At: 15,
  t1LockMs: 15 * 60 * 1000, // 15 menit
  t2LockMs: 60 * 60 * 1000, // 1 jam
  t3LockMs: 6 * 60 * 60 * 1000, // 6 jam
  t4LockMs: 24 * 60 * 60 * 1000, // 24 jam
};
const AUTH_POLICY_NET6 = {
  decayMs: 24 * 60 * 60 * 1000,
  t1At: 8,
  t2At: 12,
  t3At: 18,
  t4At: 24,
  t1LockMs: 30 * 60 * 1000, // 30 menit per /64 IPv6
  t2LockMs: 2 * 60 * 60 * 1000, // 2 jam
  t3LockMs: 12 * 60 * 60 * 1000, // 12 jam
  t4LockMs: 24 * 60 * 60 * 1000, // 24 jam
};
const AUTH_POLICY_NET4 = {
  decayMs: 60 * 60 * 1000, // 1 jam per /24 IPv4 (toleran CGNAT normal, blokir proxy spray)
  t1At: 20,
  t2At: 30,
  t3At: 45,
  t4At: 60,
  t1LockMs: 15 * 60 * 1000,
  t2LockMs: 60 * 60 * 1000,
  t3LockMs: 6 * 60 * 60 * 1000,
  t4LockMs: 24 * 60 * 60 * 1000,
};
const AUTH_POLICY_GLOBAL = {
  decayMs: 10 * 60 * 1000, // Jendela 10 menit lintas seluruh IP
  t1At: 30,
  t2At: 45,
  t3At: 70,
  t4At: 100,
  t1LockMs: 60 * 1000, // 60 detik global cooldown (anti-botnet tanpa DoS permanen)
  t2LockMs: 3 * 60 * 1000, // 3 menit
  t3LockMs: 10 * 60 * 1000, // 10 menit
  t4LockMs: 15 * 60 * 1000, // 15 menit
};
const AUTH_GLOBAL_BUCKET_KEY = 'global:auth_all';
const PUBLIC_TRACK_LIMIT_PER_MIN = 20;
const COMMENT_FLOOD_ATTEMPTS_PER_MIN = 10;

const isolateAuthGuard = new Map();
const isolateTrackGuard = new Map();
const isolateCommentFloodGuard = new Map();

function parseAllowedOrigins(env) {
  const raw = String(env.ALLOWED_ORIGIN || '*').trim();
  if (!raw || raw === '*') return ['*'];
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function isOriginAllowed(request, env) {
  const allowedList = parseAllowedOrigins(env);
  if (allowedList.includes('*')) return true;
  const reqOrigin = (request.headers.get('Origin') || '').trim().replace(/\/+$/, '');
  if (!reqOrigin) return true; // Non-browser / direct server requests
  return allowedList.includes(reqOrigin);
}

function corsHeaders(request, env) {
  const allowedList = parseAllowedOrigins(env);
  const reqOrigin = (request.headers.get('Origin') || '').trim().replace(/\/+$/, '');
  const isWildcard = allowedList.includes('*');

  let allowOrigin = '*';
  if (!isWildcard) {
    allowOrigin = allowedList.includes(reqOrigin) ? reqOrigin : allowedList[0] || '';
  }

  const headers = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  if (!isWildcard) {
    headers['Vary'] = 'Origin';
  }
  return headers;
}

function jsonResponse(data, status, request, env, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(request, env),
      ...extraHeaders,
    },
  });
}

async function readJsonWithLimit(request, maxBytes) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > maxBytes) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  if (!text.trim()) return {};
  return JSON.parse(text);
}

function getTrustedClientIp(request) {
  // Gunakan hanya CF-Connecting-IP dari edge Cloudflare untuk keamanan auth (jangan percaya X-Forwarded-For yang bisa dipalsukan klien)
  const cfIp = (request.headers.get('CF-Connecting-IP') || '').trim();
  return cfIp || 'local-dev';
}

function expandIpv6Hextets(ip) {
  const clean = String(ip || '').split('%')[0].trim().toLowerCase();
  if (!clean.includes(':')) return null;
  const halves = clean.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const lastSegment = right.length ? right[right.length - 1] : left[left.length - 1];
  if (lastSegment && lastSegment.includes('.')) {
    const octets = lastSegment.split('.');
    if (octets.length !== 4 || octets.some((o) => !/^\d{1,3}$/.test(o) || Number(o) > 255)) {
      return null;
    }
    const hi = ((Number(octets[0]) << 8) | Number(octets[1])).toString(16).padStart(4, '0');
    const lo = ((Number(octets[2]) << 8) | Number(octets[3])).toString(16).padStart(4, '0');
    if (right.length) {
      right.pop();
      right.push(hi, lo);
    } else {
      left.pop();
      left.push(hi, lo);
    }
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;
  if (halves.length === 1 && left.length !== 8) return null;
  const full = [...left, ...Array(missing).fill('0'), ...right];
  if (full.length !== 8) return null;
  return full.map((h) => h.padStart(4, '0'));
}

function extractClientSubnet(rawIp) {
  const ip = String(rawIp || '').trim();
  if (!ip || ip === 'local-dev') return null;
  if (ip.includes(':')) {
    const hextets = expandIpv6Hextets(ip);
    if (!hextets) return null;
    return { kind: 'net6', policy: AUTH_POLICY_NET6, prefix: `${hextets.slice(0, 4).join(':')}::/64` };
  }
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    return { kind: 'net4', policy: AUTH_POLICY_NET4, prefix: `${v4[1]}.${v4[2]}.${v4[3]}.0/24` };
  }
  return null;
}

async function sha256HexWorker(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getRateLimitContext(request, env) {
  const rawIp = getTrustedClientIp(request);
  const saltDigest = await sha256HexWorker(
    `mindlog-rl-v2:${String(env.ADMIN_SECRET || 'mindlog-ip-salt')}`
  );
  const ipHash = (await sha256HexWorker(`${saltDigest}:ip:${rawIp}`)).slice(0, 32);
  const subnet = extractClientSubnet(rawIp);
  const subnetHash = subnet
    ? (await sha256HexWorker(`${saltDigest}:${subnet.kind}:${subnet.prefix}`)).slice(0, 32)
    : null;
  return {
    rawIp,
    ipHash,
    subnetHash,
    subnetPolicy: subnet ? subnet.policy : null,
    globalHash: AUTH_GLOBAL_BUCKET_KEY,
  };
}

async function getHashedClientIp(request, env) {
  const ctx = await getRateLimitContext(request, env);
  return ctx.ipHash;
}

function setIsolateAuthCache(key, entry) {
  if (isolateAuthGuard.size >= 2000 && !isolateAuthGuard.has(key)) {
    const oldestKey = isolateAuthGuard.keys().next().value;
    if (oldestKey) isolateAuthGuard.delete(oldestKey);
  }
  isolateAuthGuard.set(key, entry);
}

async function checkBucketLockout(keyHash, env) {
  const now = Date.now();
  const mem = isolateAuthGuard.get(keyHash);
  if (mem && mem.lockedUntil > now) {
    return Math.ceil((mem.lockedUntil - now) / 1000);
  }

  try {
    const row = await env.DB.prepare(
      'SELECT failures, window_start, locked_until FROM auth_rate_limits WHERE ip_hash = ?1 LIMIT 1'
    )
      .bind(keyHash)
      .first();
    if (row && row.locked_until) {
      const lockTs = Date.parse(row.locked_until);
      if (Number.isFinite(lockTs) && lockTs > now) {
        setIsolateAuthCache(keyHash, {
          failures: Number(row.failures || AUTH_POLICY_IP.t1At),
          windowStart: Date.parse(row.window_start) || now,
          lockedUntil: lockTs,
        });
        return Math.ceil((lockTs - now) / 1000);
      }
    }
  } catch {
    // Jika tabel auth_rate_limits belum dimigrasi, tetap gunakan penjagaan in-memory isolate
  }
  return 0;
}

async function checkAuthLockout(ctxOrIpHash, env) {
  const keys =
    typeof ctxOrIpHash === 'string'
      ? [ctxOrIpHash, AUTH_GLOBAL_BUCKET_KEY]
      : [ctxOrIpHash.ipHash, ctxOrIpHash.subnetHash, ctxOrIpHash.globalHash].filter(Boolean);
  const results = await Promise.all(keys.map((k) => checkBucketLockout(k, env)));
  return Math.max(0, ...results);
}

function computeLockoutMsForFailures(failures, policy) {
  if (failures >= policy.t4At) return policy.t4LockMs;
  if (failures >= policy.t3At) return policy.t3LockMs;
  if (failures >= policy.t2At) return policy.t2LockMs;
  if (failures >= policy.t1At) return policy.t1LockMs;
  return 0;
}

async function recordBucketFailure(keyHash, policy, env) {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const decayCutoffIso = new Date(now - policy.decayMs).toISOString();
  const lockTier1Iso = new Date(now + policy.t1LockMs).toISOString();
  const lockTier2Iso = new Date(now + policy.t2LockMs).toISOString();
  const lockTier3Iso = new Date(now + policy.t3LockMs).toISOString();
  const lockTier4Iso = new Date(now + policy.t4LockMs).toISOString();

  try {
    // Atomic increment & progressive lockout langsung di D1 agar konsisten lintas POP & isolate Worker
    await env.DB.prepare(
      `INSERT INTO auth_rate_limits (ip_hash, failures, window_start, locked_until)
       VALUES (?1, 1, ?2, NULL)
       ON CONFLICT(ip_hash) DO UPDATE SET
         failures = CASE
           WHEN auth_rate_limits.locked_until IS NOT NULL AND auth_rate_limits.locked_until > ?2 THEN auth_rate_limits.failures
           WHEN auth_rate_limits.window_start < ?3 THEN 1
           ELSE auth_rate_limits.failures + 1
         END,
         window_start = CASE
           WHEN auth_rate_limits.locked_until IS NOT NULL AND auth_rate_limits.locked_until > ?2 THEN auth_rate_limits.window_start
           WHEN auth_rate_limits.window_start < ?3 THEN ?2
           ELSE auth_rate_limits.window_start
         END,
         locked_until = CASE
           WHEN auth_rate_limits.locked_until IS NOT NULL AND auth_rate_limits.locked_until > ?2 THEN auth_rate_limits.locked_until
           WHEN auth_rate_limits.window_start < ?3 THEN NULL
           WHEN (auth_rate_limits.failures + 1) >= ?11 THEN ?8
           WHEN (auth_rate_limits.failures + 1) >= ?10 THEN ?7
           WHEN (auth_rate_limits.failures + 1) >= ?9 THEN ?6
           WHEN (auth_rate_limits.failures + 1) >= ?4 THEN ?5
           ELSE NULL
         END`
    )
      .bind(
        keyHash,
        nowIso,
        decayCutoffIso,
        policy.t1At,
        lockTier1Iso,
        lockTier2Iso,
        lockTier3Iso,
        lockTier4Iso,
        policy.t2At,
        policy.t3At,
        policy.t4At
      )
      .run();

    const updated = await env.DB.prepare(
      'SELECT failures, window_start, locked_until FROM auth_rate_limits WHERE ip_hash = ?1 LIMIT 1'
    )
      .bind(keyHash)
      .first();
    if (updated) {
      const lockTs = updated.locked_until ? Date.parse(updated.locked_until) : 0;
      setIsolateAuthCache(keyHash, {
        failures: Number(updated.failures || 1),
        windowStart: Date.parse(updated.window_start) || now,
        lockedUntil: Number.isFinite(lockTs) ? lockTs : 0,
      });
      return;
    }
  } catch {
    // Fallback ke isolate cache jika tabel belum tersedia
  }

  const prev = isolateAuthGuard.get(keyHash);
  let failures = 1;
  let windowStart = now;
  if (prev && prev.lockedUntil > now) {
    return;
  }
  if (prev && now - prev.windowStart <= policy.decayMs) {
    failures = prev.failures + 1;
    windowStart = prev.windowStart;
  }
  const lockMs = computeLockoutMsForFailures(failures, policy);
  setIsolateAuthCache(keyHash, {
    failures,
    windowStart,
    lockedUntil: lockMs > 0 ? now + lockMs : 0,
  });
}

async function recordAuthFailure(ctxOrIpHash, env) {
  if (typeof ctxOrIpHash === 'string') {
    await Promise.all([
      recordBucketFailure(ctxOrIpHash, AUTH_POLICY_IP, env),
      recordBucketFailure(AUTH_GLOBAL_BUCKET_KEY, AUTH_POLICY_GLOBAL, env),
    ]);
    return;
  }
  const tasks = [
    recordBucketFailure(ctxOrIpHash.ipHash, AUTH_POLICY_IP, env),
    recordBucketFailure(ctxOrIpHash.globalHash, AUTH_POLICY_GLOBAL, env),
  ];
  if (ctxOrIpHash.subnetHash && ctxOrIpHash.subnetPolicy) {
    tasks.push(recordBucketFailure(ctxOrIpHash.subnetHash, ctxOrIpHash.subnetPolicy, env));
  }
  await Promise.all(tasks);
}

async function clearAuthFailures(ctxOrIpHash, env) {
  const keys =
    typeof ctxOrIpHash === 'string'
      ? [ctxOrIpHash, AUTH_GLOBAL_BUCKET_KEY]
      : [ctxOrIpHash.ipHash, ctxOrIpHash.subnetHash, ctxOrIpHash.globalHash].filter(Boolean);
  for (const k of keys) {
    isolateAuthGuard.delete(k);
  }
  try {
    await Promise.all(
      keys.map((k) =>
        env.DB.prepare('DELETE FROM auth_rate_limits WHERE ip_hash = ?1').bind(k).run()
      )
    );
  } catch {
    // ignore
  }
}

async function requireAdminAuth(request, env) {
  const rlCtx = await getRateLimitContext(request, env);
  const lockedSeconds = await checkAuthLockout(rlCtx, env);
  if (lockedSeconds > 0) {
    return {
      ok: false,
      response: jsonResponse(
        { error: `Akses dibatasi sementara (${lockedSeconds} detik).` },
        429,
        request,
        env,
        { 'Retry-After': String(lockedSeconds), 'Cache-Control': 'no-store' }
      ),
    };
  }
  if (!(await isAuthorized(request, env))) {
    await recordAuthFailure(rlCtx, env);
    return {
      ok: false,
      response: jsonResponse({ error: 'Unauthorized' }, 401, request, env, {
        'Cache-Control': 'no-store',
      }),
    };
  }
  await clearAuthFailures(rlCtx, env);
  return { ok: true, rlCtx };
}

function isPublicWriteFlood(ipHash) {
  const now = Date.now();
  const entry = isolateTrackGuard.get(ipHash);
  if (!entry || now - entry.windowStart > 60_000) {
    isolateTrackGuard.set(ipHash, { count: 1, windowStart: now });
    if (isolateTrackGuard.size > 2000) {
      // Pangkas entri lama agar memori Worker tetap ringan
      const oldestKey = isolateTrackGuard.keys().next().value;
      if (oldestKey) isolateTrackGuard.delete(oldestKey);
    }
    return false;
  }
  entry.count += 1;
  return entry.count > PUBLIC_TRACK_LIMIT_PER_MIN;
}

function isValidSlug(slug) {
  return /^[a-z0-9][a-z0-9-]{0,120}$/.test(slug);
}

const GENERIC_UA_TOKENS = new Set([
  'mozilla',
  'applewebkit',
  'khtml',
  'gecko',
  'chrome',
  'safari',
  'firefox',
  'edge',
  'edg',
  'opr',
  'opera',
  'compatible',
  'mobile',
  'linux',
  'android',
  'windows',
  'macintosh',
  'http',
  'https',
  'www',
  'bot',
  'crawler',
  'spider',
  'slurp',
]);

function extractGenericCrawlerToken(userAgent) {
  const withoutUrls = String(userAgent || '').replace(/https?:\/\/[^\s);]+/gi, ' ');
  const tokens = withoutUrls.match(/[A-Za-z][A-Za-z0-9._-]{2,48}(?:\/[0-9A-Za-z._-]+)?/g) || [];

  for (const token of tokens) {
    const base = token.split('/')[0].replace(/^[._-]+|[._-]+$/g, '');
    const lower = base.toLowerCase();
    if (!base || base.length < 4 || GENERIC_UA_TOKENS.has(lower)) continue;
    if (/(?:bot|crawl|spider|slurp|fetcher|scraper|archiver)/i.test(base)) {
      return base;
    }
  }
  return null;
}

function detectBot(userAgent) {
  const raw = String(userAgent || '');
  const ua = raw.toLowerCase();
  if (!ua) return { viewerType: 'human', botName: null };

  const bots = [
    [/google-inspectiontool/, 'Google-InspectionTool'],
    [/storebot-google/, 'Storebot-Google'],
    [/googleother/, 'GoogleOther'],
    [/google-extended/, 'Google-Extended'],
    [
      /googlebot|adsbot-google|apis-google|mediapartners-google|feedfetcher-google|google-read-aloud|googleproducer/,
      'Googlebot',
    ],
    [/bingbot|msnbot|adidxbot|bingpreview/, 'Bingbot'],
    [/oai-searchbot/, 'OAI-SearchBot'],
    [/chatgpt-user/, 'ChatGPT-User'],
    [/gptbot/, 'GPTBot'],
    [/claudebot|claude-web|claude-user|anthropic-ai/, 'ClaudeBot'],
    [/perplexitybot|perplexity-user/, 'PerplexityBot'],
    [/reflectionbot/, 'ReflectionBot'],
    [/bytespider/, 'Bytespider'],
    [/amazonbot/, 'Amazonbot'],
    [/meta-externalagent|meta-externalfetcher|facebookbot/, 'Meta-ExternalAgent'],
    [/applebot/, 'Applebot'],
    [/ccbot/, 'CCBot'],
    [/cohere-ai/, 'Cohere-AI'],
    [/mistralai-user/, 'MistralAI'],
    [/youbot/, 'YouBot'],
    [/diffbot/, 'Diffbot'],
    [/timpibot/, 'Timpibot'],
    [/omgili|webzio/, 'Webz.io'],
    [/yandexbot|yandeximages|yandex/, 'YandexBot'],
    [/duckduckbot|duckassistbot/, 'DuckDuckBot'],
    [/baiduspider/, 'Baiduspider'],
    [/petalbot/, 'PetalBot'],
    [/seznambot/, 'SeznamBot'],
    [/sogou/, 'SogouSpider'],
    [/qwantify|qwantbot/, 'Qwantify'],
    [/coccocbot/, 'CocCocBot'],
    [/mojeekbot/, 'MojeekBot'],
    [/ahrefsbot|ahrefssiteaudit/, 'AhrefsBot'],
    [/semrushbot|siteauditbot/, 'SemrushBot'],
    [/mj12bot/, 'MJ12bot'],
    [/dotbot/, 'DotBot'],
    [/blexbot/, 'BLEXBot'],
    [/dataforseobot/, 'DataForSeoBot'],
    [/screaming frog/, 'ScreamingFrog'],
    [/ia_archiver|archive\.org_bot/, 'Archive.org'],
    [/chrome-lighthouse|lighthouse/, 'Lighthouse'],
    [/whatsapp/, 'WhatsAppBot'],
    [/telegrambot/, 'TelegramBot'],
    [/facebookexternalhit|facebot/, 'FacebookPreview'],
    [/twitterbot/, 'X/TwitterBot'],
    [/linkedinbot/, 'LinkedInBot'],
    [/discordbot/, 'DiscordBot'],
    [/slackbot/, 'SlackBot'],
    [/pinterestbot|pinterest/, 'PinterestBot'],
    [/uptimerobot|better stack|statuscake|pingdom|hetrixtools/, 'UptimeMonitor'],
    [/headlesschrome/, 'HeadlessChrome'],
  ];

  for (const [regex, label] of bots) {
    if (regex.test(ua)) {
      return { viewerType: 'bot', botName: label };
    }
  }

  if (/bot|crawl|spider|slurp|fetcher|scraper|archiver/.test(ua)) {
    const extracted = extractGenericCrawlerToken(raw);
    return { viewerType: 'bot', botName: extracted || 'CrawlerLainnya' };
  }

  return { viewerType: 'human', botName: null };
}

async function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a || '');
  const bBytes = enc.encode(b || '');
  const aHash = new Uint8Array(await crypto.subtle.digest('SHA-256', aBytes));
  const bHash = new Uint8Array(await crypto.subtle.digest('SHA-256', bBytes));
  let diff = 0;
  for (let i = 0; i < aHash.length; i++) {
    diff |= aHash[i] ^ bHash[i];
  }
  return diff === 0 && a.length > 0 && b.length > 0;
}

async function isAuthorized(request, env) {
  const secret = env.ADMIN_SECRET;
  if (!secret) return false;
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return timingSafeEqual(token, secret);
}

function mapRowToNote(row) {
  let tags = [];
  try {
    tags = JSON.parse(row.tags_json || '[]');
  } catch {
    tags = [];
  }
  let rawVisibility = {};
  if (row && typeof row.visibility_json === 'string' && row.visibility_json.trim()) {
    try {
      rawVisibility = JSON.parse(row.visibility_json);
    } catch {
      rawVisibility = {};
    }
  }
  const visibility = normalizeArticleVisibilityWorker(rawVisibility);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    contentMd: row.content_md,
    tags,
    status: row.status,
    hasLockedBlocks: Boolean(row.has_locked_blocks),
    lockedCount: Number(row.locked_count || 0),
    coverImage: row.cover_image || undefined,
    coverDisplayMode: row.cover_display_mode === 'card-og-only' ? 'card-og-only' : 'poster',
    ...(visibility ? { visibility } : {}),
    author: row.author,
    readingTimeMin: Number(row.reading_time_min || 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNoteToFrontpagePreloadCard(note) {
  const inlineImg = !note.coverImage ? extractFirstPublicImageForSeoWorker(note.contentMd) : '';
  const visibility = normalizeArticleVisibilityWorker(note.visibility);
  return {
    id: note.id || note.slug,
    slug: note.slug,
    title: note.title,
    summary: note.summary || markdownToSnippetWorker(note.contentMd || '', 175),
    contentMd: inlineImg ? `![](${inlineImg})` : '',
    tags: Array.isArray(note.tags) ? note.tags : [],
    status: note.status === 'draft' ? 'draft' : 'published',
    hasLockedBlocks: Boolean(note.hasLockedBlocks),
    lockedCount: Number(note.lockedCount || 0),
    coverImage: note.coverImage || undefined,
    coverDisplayMode: note.coverDisplayMode === 'card-og-only' ? 'card-og-only' : 'poster',
    ...(visibility ? { visibility } : {}),
    author: note.author || 'Developer Owner',
    readingTimeMin: Number(note.readingTimeMin || 1),
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

let hasEnsuredCoverDisplayColumn = false;

async function ensureNotesCoverDisplayColumn(env) {
  if (hasEnsuredCoverDisplayColumn) return;
  try {
    await env.DB.prepare(
      "ALTER TABLE notes ADD COLUMN cover_display_mode TEXT NOT NULL DEFAULT 'poster'"
    ).run();
  } catch {
    // Abaikan jika kolom cover_display_mode sudah ada
  }
  hasEnsuredCoverDisplayColumn = true;
}

let hasEnsuredVisibilityColumn = false;

async function ensureNotesVisibilityColumn(env) {
  if (hasEnsuredVisibilityColumn) return;
  try {
    await env.DB.prepare(
      "ALTER TABLE notes ADD COLUMN visibility_json TEXT NOT NULL DEFAULT '{}'"
    ).run();
  } catch {
    // Abaikan jika kolom visibility_json sudah ada
  }
  hasEnsuredVisibilityColumn = true;
}

function normalizeVisibilityModeWorker(raw) {
  if (raw === 'show' || raw === 'hide') return raw;
  return 'inherit';
}

function normalizeArticleVisibilityWorker(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const comments = normalizeVisibilityModeWorker(raw.comments);
  const toc = normalizeVisibilityModeWorker(raw.toc);
  const related = normalizeVisibilityModeWorker(raw.related);
  const affiliate = normalizeVisibilityModeWorker(raw.affiliate);
  const out = {};
  if (comments !== 'inherit') out.comments = comments;
  if (toc !== 'inherit') out.toc = toc;
  if (related !== 'inherit') out.related = related;
  if (affiliate !== 'inherit') out.affiliate = affiliate;
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeTagVisibilityRulesWorker(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [rawKey, rawVal] of Object.entries(raw)) {
    const key = String(rawKey || '')
      .trim()
      .replace(/^#+/, '')
      .toLowerCase()
      .slice(0, 64);
    if (!key) continue;
    const clean = normalizeArticleVisibilityWorker(rawVal);
    if (!clean) continue;
    out[key] = clean;
    if (Object.keys(out).length >= 200) break;
  }
  return out;
}

function resolveArticleVisibilityWorker(site, commentsCfg, noteOrRow) {
  const safeSite = site && typeof site === 'object' ? site : {};
  const safeComments = commentsCfg && typeof commentsCfg === 'object' ? commentsCfg : {};
  const tagRules = normalizeTagVisibilityRulesWorker(safeSite.tagVisibilityRules);

  let rawTags = [];
  if (noteOrRow && Array.isArray(noteOrRow.tags)) {
    rawTags = noteOrRow.tags;
  } else if (noteOrRow && typeof noteOrRow.tags_json === 'string') {
    try {
      const parsedTags = JSON.parse(noteOrRow.tags_json);
      if (Array.isArray(parsedTags)) rawTags = parsedTags;
    } catch {
      rawTags = [];
    }
  }
  const seenTags = new Set();
  const normalizedTags = [];
  for (const rawTag of rawTags) {
    const k = String(rawTag || '')
      .trim()
      .replace(/^#+/, '')
      .toLowerCase()
      .slice(0, 64);
    if (!k || seenTags.has(k)) continue;
    seenTags.add(k);
    normalizedTags.push(k);
  }

  let articleVisibility = undefined;
  if (noteOrRow && noteOrRow.visibility && typeof noteOrRow.visibility === 'object') {
    articleVisibility = normalizeArticleVisibilityWorker(noteOrRow.visibility);
  } else if (noteOrRow && typeof noteOrRow.visibility_json === 'string') {
    try {
      articleVisibility = normalizeArticleVisibilityWorker(JSON.parse(noteOrRow.visibility_json));
    } catch {
      articleVisibility = undefined;
    }
  }

  const resolveFeature = (feature, globalDefault) => {
    const articleMode = normalizeVisibilityModeWorker(articleVisibility?.[feature]);
    if (articleMode === 'show') return true;
    if (articleMode === 'hide') return false;

    let hasShowTag = false;
    for (const tag of normalizedTags) {
      const rule = tagRules[tag];
      if (!rule) continue;
      const mode = normalizeVisibilityModeWorker(rule[feature]);
      if (mode === 'hide') return false;
      if (mode === 'show') hasShowTag = true;
    }
    if (hasShowTag) return true;
    return globalDefault;
  };

  return {
    comments: resolveFeature('comments', safeComments.enabled !== false),
    toc: resolveFeature('toc', safeSite.showArticleToc !== false),
    related: resolveFeature('related', safeSite.showInlineRelated !== false),
    affiliate: resolveFeature('affiliate', Boolean(safeSite.shopeeRotator?.enabled)),
  };
}

function extractD1ImageIdFromUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;
  const match = clean.match(/\/api\/images\/([a-zA-Z0-9._-]+)(?:[?#].*)?$/);
  if (!match?.[1]) return null;
  return match[1].replace(/\.(?:webp|jpe?g|png|gif|avif|svg)$/i, '');
}

async function cleanupUnusedD1Image(env, imageUrl, excludingSlug = '') {
  const imgId = extractD1ImageIdFromUrl(imageUrl);
  if (!imgId) return false;
  const pattern = `%/api/images/${imgId}%`;
  const refRow = excludingSlug
    ? await env.DB.prepare(
        'SELECT slug FROM notes WHERE slug != ?1 AND (cover_image LIKE ?2 OR content_md LIKE ?2) LIMIT 1'
      )
        .bind(excludingSlug, pattern)
        .first()
    : await env.DB.prepare(
        'SELECT slug FROM notes WHERE cover_image LIKE ?1 OR content_md LIKE ?1 LIMIT 1'
      )
        .bind(pattern)
        .first();
  if (refRow) return false;
  await env.DB.prepare('DELETE FROM images WHERE id = ?1').bind(imgId).run();
  return true;
}

async function logPageView(
  request,
  env,
  slug,
  refererOverride = '',
  uaOverride = '',
  countryOverride = ''
) {
  try {
    const ua = uaOverride || request.headers.get('User-Agent') || '';
    const country = countryOverride || request.headers.get('CF-IPCountry') || '';
    const referer = refererOverride || request.headers.get('Referer') || '';
    const { viewerType, botName } = detectBot(ua);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();

    if (viewerType === 'bot' && botName) {
      const dedupeSince = new Date(nowMs - 15000).toISOString();
      const recentBotHit = await env.DB.prepare(
        `SELECT 1 FROM page_views
         WHERE slug = ?1 AND viewer_type = 'bot' AND bot_name = ?2 AND viewed_at >= ?3
         LIMIT 1`
      )
        .bind(slug, botName, dedupeSince)
        .first();
      if (recentBotHit) {
        return;
      }
    }

    await env.DB.prepare(
      `INSERT INTO page_views (slug, viewer_type, bot_name, user_agent, country, referer, viewed_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
    )
      .bind(slug, viewerType, botName, ua.slice(0, 300), country, referer.slice(0, 300), now)
      .run();
  } catch {
    // Jangan gagalkan respons utama jika pencatatan analitik gagal
  }
}

async function ensureSiteConfigTable(env) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS site_config (
       id TEXT PRIMARY KEY,
       config_json TEXT NOT NULL,
       updated_at TEXT NOT NULL
     )`
  ).run();
}

let hasEnsuredPageViewsArchiveTable = false;

function getStatsArchiveCutoff(retentionDays = STATS_RETENTION_DAYS) {
  const safeDays = Math.max(1, Math.floor(Number(retentionDays) || STATS_RETENTION_DAYS));
  const rawCutoff = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);
  const utcMidnight = new Date(
    Date.UTC(rawCutoff.getUTCFullYear(), rawCutoff.getUTCMonth(), rawCutoff.getUTCDate(), 0, 0, 0, 0)
  );
  const cutoffIso = utcMidnight.toISOString();
  return {
    retentionDays: safeDays,
    cutoffIso,
    cutoffDay: cutoffIso.slice(0, 10),
  };
}

async function ensurePageViewsArchiveTable(env) {
  if (hasEnsuredPageViewsArchiveTable) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS page_views_daily_archive (
       day_date TEXT NOT NULL,
       slug TEXT NOT NULL,
       viewer_type TEXT NOT NULL CHECK (viewer_type IN ('human', 'bot')),
       bot_name TEXT NOT NULL DEFAULT '',
       sample_user_agent TEXT NOT NULL DEFAULT '',
       hit_count INTEGER NOT NULL DEFAULT 0,
       last_seen_at TEXT NOT NULL,
       archived_at TEXT NOT NULL,
       PRIMARY KEY (day_date, slug, viewer_type, bot_name)
     )`
  ).run();
  await env.DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_archive_day ON page_views_daily_archive(day_date DESC)'
  ).run();
  await env.DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_archive_slug ON page_views_daily_archive(slug, day_date DESC)'
  ).run();
  hasEnsuredPageViewsArchiveTable = true;
}

async function archiveOldPageViews(env, retentionDays = STATS_RETENTION_DAYS, options = {}) {
  await ensurePageViewsArchiveTable(env);
  const maxBatches = Math.max(1, Math.min(30, Number(options.maxBatches || 4)));
  const batchLimit = 250;
  const { cutoffIso } = getStatsArchiveCutoff(retentionDays);

  let archivedRawRows = 0;
  let batchesRun = 0;

  for (let pass = 0; pass < maxBatches; pass++) {
    const { results } = await env.DB.prepare(
      `SELECT id, substr(viewed_at, 1, 10) AS dayDate, slug,
              viewer_type AS viewerType, COALESCE(bot_name, '') AS botName,
              COALESCE(user_agent, '') AS userAgent, viewed_at AS viewedAt
       FROM page_views
       WHERE viewed_at < ?1
       ORDER BY id ASC
       LIMIT ?2`
    )
      .bind(cutoffIso, batchLimit)
      .all();

    const rows = results || [];
    if (rows.length === 0) break;

    const bucketMap = new Map();
    const idsToDelete = [];
    const archivedAt = new Date().toISOString();

    for (const row of rows) {
      const id = Number(row.id);
      if (!Number.isFinite(id)) continue;
      idsToDelete.push(id);

      const dayDate = String(row.dayDate || row.viewedAt || '').slice(0, 10) || cutoffIso.slice(0, 10);
      const slug = String(row.slug || '').trim() || 'unknown';
      const viewerType = row.viewerType === 'bot' ? 'bot' : 'human';
      const rawUa = String(row.userAgent || '').trim().slice(0, 300);
      let resolvedBotName = '';
      if (viewerType === 'bot') {
        const rawBotName = String(row.botName || '').trim();
        const shouldReclassify =
          Boolean(rawUa) &&
          (!rawBotName ||
            rawBotName === 'CrawlerLainnya' ||
            rawBotName === 'OtherCrawler' ||
            rawBotName === 'SocialPreviewBot');
        resolvedBotName =
          (shouldReclassify ? detectBot(rawUa).botName : null) || rawBotName || 'CrawlerLainnya';
      }

      const key = `${dayDate}\0${slug}\0${viewerType}\0${resolvedBotName}`;
      const rowViewedAt = String(row.viewedAt || `${dayDate}T00:00:00.000Z`);
      const prev = bucketMap.get(key);
      if (!prev) {
        bucketMap.set(key, {
          dayDate,
          slug,
          viewerType,
          botName: resolvedBotName,
          sampleUserAgent: rawUa,
          hitCount: 1,
          lastSeenAt: rowViewedAt,
        });
      } else {
        prev.hitCount += 1;
        if (rowViewedAt >= prev.lastSeenAt) {
          prev.lastSeenAt = rowViewedAt;
          if (rawUa) prev.sampleUserAgent = rawUa;
        } else if (!prev.sampleUserAgent && rawUa) {
          prev.sampleUserAgent = rawUa;
        }
      }
    }

    if (idsToDelete.length === 0) break;

    const statements = [];
    for (const b of bucketMap.values()) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO page_views_daily_archive
             (day_date, slug, viewer_type, bot_name, sample_user_agent, hit_count, last_seen_at, archived_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
           ON CONFLICT(day_date, slug, viewer_type, bot_name) DO UPDATE SET
             hit_count = page_views_daily_archive.hit_count + excluded.hit_count,
             last_seen_at = CASE
               WHEN excluded.last_seen_at > page_views_daily_archive.last_seen_at THEN excluded.last_seen_at
               ELSE page_views_daily_archive.last_seen_at
             END,
             sample_user_agent = CASE
               WHEN excluded.sample_user_agent != '' AND excluded.last_seen_at >= page_views_daily_archive.last_seen_at THEN excluded.sample_user_agent
               WHEN page_views_daily_archive.sample_user_agent = '' THEN excluded.sample_user_agent
               ELSE page_views_daily_archive.sample_user_agent
             END,
             archived_at = excluded.archived_at`
        ).bind(
          b.dayDate,
          b.slug,
          b.viewerType,
          b.botName,
          b.sampleUserAgent,
          b.hitCount,
          b.lastSeenAt,
          archivedAt
        )
      );
    }

    for (let i = 0; i < idsToDelete.length; i += 80) {
      const chunk = idsToDelete.slice(i, i + 80);
      const placeholders = chunk.map((_, idx) => `?${idx + 1}`).join(', ');
      statements.push(
        env.DB.prepare(`DELETE FROM page_views WHERE id IN (${placeholders})`).bind(...chunk)
      );
    }

    await env.DB.batch(statements);
    archivedRawRows += idsToDelete.length;
    batchesRun += 1;

    if (rows.length < batchLimit) break;
  }

  const remainingRow = await env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM page_views WHERE viewed_at < ?1'
  )
    .bind(cutoffIso)
    .first();

  return {
    ok: true,
    archivedRawRows,
    batchesRun,
    remainingPendingRows: Number(remainingRow?.cnt || 0),
  };
}

async function getStatsArchiveSummary(env, retentionDays = STATS_RETENTION_DAYS) {
  await ensurePageViewsArchiveTable(env);
  const { cutoffIso } = getStatsArchiveCutoff(retentionDays);

  const liveCounts = await env.DB.prepare(
    `SELECT
       COUNT(*) AS liveRowCount,
       SUM(CASE WHEN viewed_at < ?1 THEN 1 ELSE 0 END) AS pendingArchiveRowCount
     FROM page_views`
  )
    .bind(cutoffIso)
    .first();

  const archiveCounts = await env.DB.prepare(
    `SELECT
       COUNT(*) AS archivedRowCount,
       COALESCE(SUM(hit_count), 0) AS archivedTotalViews,
       COALESCE(SUM(CASE WHEN viewer_type = 'human' THEN hit_count ELSE 0 END), 0) AS archivedHumanViews,
       COALESCE(SUM(CASE WHEN viewer_type = 'bot' THEN hit_count ELSE 0 END), 0) AS archivedBotViews,
       MIN(day_date) AS oldestArchivedDay,
       MAX(day_date) AS newestArchivedDay,
       MAX(archived_at) AS lastArchivedAt
     FROM page_views_daily_archive`
  ).first();

  return {
    retentionDays,
    cutoffIso,
    liveRowCount: Number(liveCounts?.liveRowCount || 0),
    pendingArchiveRowCount: Number(liveCounts?.pendingArchiveRowCount || 0),
    archivedRowCount: Number(archiveCounts?.archivedRowCount || 0),
    archivedTotalViews: Number(archiveCounts?.archivedTotalViews || 0),
    archivedHumanViews: Number(archiveCounts?.archivedHumanViews || 0),
    archivedBotViews: Number(archiveCounts?.archivedBotViews || 0),
    oldestArchivedDay: archiveCounts?.oldestArchivedDay ? String(archiveCounts.oldestArchivedDay) : null,
    newestArchivedDay: archiveCounts?.newestArchivedDay ? String(archiveCounts.newestArchivedDay) : null,
    lastArchivedAt: archiveCounts?.lastArchivedAt ? String(archiveCounts.lastArchivedAt) : null,
  };
}

let hasEnsuredCommentsTable = false;

async function ensureCommentsTable(env) {
  if (hasEnsuredCommentsTable) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS comments (
       id TEXT PRIMARY KEY,
       article_slug TEXT NOT NULL,
       parent_id TEXT DEFAULT NULL,
       author_name TEXT NOT NULL,
       author_role TEXT NOT NULL DEFAULT 'guest' CHECK (author_role IN ('guest', 'admin')),
       content TEXT NOT NULL,
       status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'spam')),
       is_pinned INTEGER NOT NULL DEFAULT 0,
       flag_reason TEXT DEFAULT NULL,
       ip_hash TEXT NOT NULL,
       created_at TEXT NOT NULL
     )`
  ).run();
  await env.DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_comments_public ON comments(article_slug, status, is_pinned DESC, created_at DESC)'
  ).run();
  await env.DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_comments_status_time ON comments(status, created_at DESC)'
  ).run();
  await env.DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_comments_ip_time ON comments(ip_hash, created_at DESC)'
  ).run();
  hasEnsuredCommentsTable = true;
}

function sanitizeBannerRotatorPayload(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const str = (val, maxLen) => String(val ?? '').slice(0, maxLen);
  const safeHex = (val, fallback) => {
    const s = str(val, 16).trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s.toLowerCase() : fallback;
  };
  const safeUrl = (val) => {
    const s = str(val, 600).trim();
    if (!s) return '';
    return /^(https?:\/\/|\/)/i.test(s) ? s : '';
  };

  const rawSlots = Array.isArray(raw.slots) ? raw.slots.slice(0, 10) : [];
  const slots = rawSlots.map((slot, idx) => {
    const s = slot && typeof slot === 'object' ? slot : {};
    const numSec = Number(s.autoHideSeconds);
    const autoHideSeconds = Number.isFinite(numSec)
      ? Math.max(2, Math.min(120, Math.round(numSec)))
      : 10;
    const secondaryAction =
      s.secondaryBtnAction === 'dismiss' ||
      s.secondaryBtnAction === 'next-slot' ||
      s.secondaryBtnAction === 'open-url'
        ? s.secondaryBtnAction
        : 'dismiss';
    const primaryAction =
      s.primaryBtnAction === 'dismiss' ||
      s.primaryBtnAction === 'next-slot' ||
      s.primaryBtnAction === 'open-url'
        ? s.primaryBtnAction
        : 'dismiss';
    const reappearRule =
      s.reappearRule === 'every-visit' ||
      s.reappearRule === 'once-per-session' ||
      s.reappearRule === 'once-per-day'
        ? s.reappearRule
        : 'every-visit';

    return {
      id: Number(s.id) >= 1 && Number(s.id) <= 10 ? Math.round(Number(s.id)) : idx + 1,
      enabled: Boolean(s.enabled),
      label: str(s.label, 80),
      bgColor: safeHex(s.bgColor, '#ffffff'),
      accentColor: safeHex(s.accentColor, '#0f172a'),
      message: str(s.message, 500),
      linkLabel: str(s.linkLabel, 80),
      linkUrl: safeUrl(s.linkUrl),
      linkNewTab: Boolean(s.linkNewTab),
      secondaryBtnLabel: str(s.secondaryBtnLabel, 60),
      secondaryBtnAction: secondaryAction,
      secondaryBtnUrl: safeUrl(s.secondaryBtnUrl),
      primaryBtnLabel: str(s.primaryBtnLabel, 60),
      primaryBtnAction: primaryAction,
      primaryBtnUrl: safeUrl(s.primaryBtnUrl),
      dismissMode: s.dismissMode === 'click-only' ? 'click-only' : 'auto-disappear',
      autoHideSeconds,
      reappearRule,
    };
  });

  return {
    enabled: Boolean(raw.enabled),
    rotationOrder: raw.rotationOrder === 'random' ? 'random' : 'sequential',
    afterDisappear: raw.afterDisappear === 'rotate-next' ? 'rotate-next' : 'stay-hidden',
    slots,
  };
}

function sanitizeShopeeRotatorPayload(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const str = (val, maxLen) => String(val ?? '').slice(0, maxLen);
  const safeShopeeUrl = (val, maxLen = 900) => {
    const s = str(val, maxLen).trim();
    if (!s || !/^https?:\/\//i.test(s)) return '';
    try {
      const parsed = new URL(s);
      const h = parsed.hostname.toLowerCase();
      const ok =
        h === 'shopee.co.id' ||
        h.endsWith('.shopee.co.id') ||
        h === 's.shopee.co.id' ||
        h === 'shope.ee' ||
        h === 'www.shope.ee' ||
        /^(?:[a-z0-9-]+\.)*shopee\.(?:sg|com\.my|co\.th|vn|ph)$/i.test(h);
      return ok ? parsed.toString() : '';
    } catch {
      return '';
    }
  };
  const safeImgUrl = (val) => {
    const s = str(val, 900).trim();
    if (!s) return '';
    return /^(https?:\/\/|\/)/i.test(s) && !s.startsWith('//') ? s : '';
  };

  const allowedHosts = new Set([
    's.shopee.co.id',
    's.shopee.sg',
    's.shopee.com.my',
    's.shopee.co.th',
    's.shopee.vn',
    's.shopee.ph',
  ]);
  const rawHost = str(raw.redirHost, 64)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+.*$/, '');
  const redirHost = allowedHosts.has(rawHost) ? rawHost : 's.shopee.co.id';

  const affiliateId = str(raw.affiliateId, 48)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const rawSubIdPrefix = str(raw.subIdPrefix, 80)
    .trim()
    .replace(/[^A-Za-z]/g, '');
  const subIdPrefix = rawSubIdPrefix.toLowerCase() === 'blog' ? '' : rawSubIdPrefix;

  const rotationOrder =
    raw.rotationOrder === 'sequential' || raw.rotationOrder === 'random'
      ? raw.rotationOrder
      : 'per-slug';
  const placement =
    raw.placement === 'mid' || raw.placement === 'both' ? raw.placement : 'bottom';
  const displayMode =
    raw.displayMode === 'card' || raw.displayMode === 'link' ? raw.displayMode : 'auto';
  const autoMarkEmptyTagAsFallbackGlobal = raw.autoMarkEmptyTagAsFallbackGlobal !== false;

  const normalizeTags = (arr, limit) => {
    const list = Array.isArray(arr) ? arr : [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const k = str(item, 64).trim().replace(/^#+/, '').toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(k);
      if (out.length >= limit) break;
    }
    return out;
  };

  const excludedSlugs = (() => {
    const list = Array.isArray(raw.excludedSlugs) ? raw.excludedSlugs : [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const k = str(item, 140)
        .trim()
        .toLowerCase()
        .replace(/^\/+note\//, '')
        .replace(/^\/+|\/+$/g, '');
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(k);
      if (out.length >= 300) break;
    }
    return out;
  })();

  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 300) : [];
  const items = [];
  for (let i = 0; i < rawItems.length; i++) {
    const it = rawItems[i];
    if (!it || typeof it !== 'object') continue;
    const productUrl = safeShopeeUrl(it.productUrl, 900);
    if (!productUrl) continue;
    const id =
      str(it.id, 48)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '') || `shp-${i + 1}`;
    const title = str(it.title, 140).trim();
    if (!title) continue;
    const description = str(it.description, 400).trim();
    const imageUrl = safeImgUrl(it.imageUrl);
    const targetTags = normalizeTags(it.targetTags, 25);
    const ctaLabel = str(it.ctaLabel, 80).trim();
    const badge = str(it.badge, 32).trim();
    const isFallbackGlobal =
      typeof it.isFallbackGlobal === 'boolean'
        ? it.isFallbackGlobal
        : autoMarkEmptyTagAsFallbackGlobal && targetTags.length === 0;
    items.push({
      id,
      enabled: it.enabled !== false,
      productUrl,
      title,
      description,
      imageUrl,
      targetTags,
      ctaLabel,
      ...(badge ? { badge } : {}),
      isFallbackGlobal,
    });
  }

  const rawMinWords = Number(raw.minPublicWords);
  const minPublicWords = Number.isFinite(rawMinWords)
    ? Math.max(1, Math.min(5000, Math.round(rawMinWords)))
    : 300;

  return {
    enabled: Boolean(raw.enabled),
    affiliateId,
    redirHost,
    subIdPrefix,
    rotationOrder,
    placement,
    displayMode,
    showTransparencyLabel: raw.showTransparencyLabel !== false,
    defaultTransparencyLabel:
      str(raw.defaultTransparencyLabel, 40).trim() || 'Tautan Afiliasi',
    defaultCtaLabel:
      str(raw.defaultCtaLabel, 80).trim() || 'Cek Harga di Shopee',
    autoMarkEmptyTagAsFallbackGlobal,
    fallbackToAllWhenNoTagMatch: Boolean(raw.fallbackToAllWhenNoTagMatch),
    stripTrackingQueryParams: raw.stripTrackingQueryParams !== false,
    minPublicWords,
    excludedSlugs,
    excludedTags:
      raw.excludedTags !== undefined
        ? normalizeTags(raw.excludedTags, 150)
        : ['kebijakan', 'edukasi-anak', 'opini-sensitif'],
    items,
  };
}

let hasEnsuredShopeeProductsTable = false;
let ensureShopeeTablePromise = null;

async function ensureShopeeProductsTable(env, { force = false } = {}) {
  if (!env || !env.DB) {
    throw new Error('D1 binding DB tidak tersedia.');
  }
  if (force) {
    hasEnsuredShopeeProductsTable = false;
  }
  if (hasEnsuredShopeeProductsTable) {
    return {
      ok: true,
      table: 'shopee_products',
      indexes: ['idx_shopee_enabled_order', 'idx_shopee_sort_order'],
    };
  }
  if (!ensureShopeeTablePromise) {
    ensureShopeeTablePromise = (async () => {
      await env.DB.batch([
        env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS shopee_products (
             id TEXT PRIMARY KEY,
             sort_order INTEGER NOT NULL DEFAULT 0,
             enabled INTEGER NOT NULL DEFAULT 1,
             product_url TEXT NOT NULL,
             title TEXT NOT NULL,
             description TEXT NOT NULL DEFAULT '',
             image_url TEXT NOT NULL DEFAULT '',
             target_tags_json TEXT NOT NULL DEFAULT '[]',
             cta_label TEXT NOT NULL DEFAULT '',
             badge TEXT NOT NULL DEFAULT '',
             is_fallback_global INTEGER NOT NULL DEFAULT 0,
             created_at TEXT NOT NULL,
             updated_at TEXT NOT NULL
           )`
        ),
        env.DB.prepare(
          'CREATE INDEX IF NOT EXISTS idx_shopee_enabled_order ON shopee_products(enabled, sort_order ASC, updated_at DESC)'
        ),
        env.DB.prepare(
          'CREATE INDEX IF NOT EXISTS idx_shopee_sort_order ON shopee_products(sort_order ASC, created_at ASC)'
        ),
      ]);
      hasEnsuredShopeeProductsTable = true;
      return {
        ok: true,
        table: 'shopee_products',
        indexes: ['idx_shopee_enabled_order', 'idx_shopee_sort_order'],
      };
    })().catch((err) => {
      hasEnsuredShopeeProductsTable = false;
      throw err;
    }).finally(() => {
      ensureShopeeTablePromise = null;
    });
  }
  return ensureShopeeTablePromise;
}

async function verifyShopeeTableBootstrap(env) {
  const { results } = await env.DB.prepare(
    `SELECT name, type FROM sqlite_master
     WHERE name IN ('shopee_products', 'idx_shopee_enabled_order', 'idx_shopee_sort_order')`
  ).all();
  const found = (results || []).map((r) => ({ name: String(r.name), type: String(r.type) }));
  return {
    tableExists: found.some((r) => r.name === 'shopee_products' && r.type === 'table'),
    indexes: found.filter((r) => r.type === 'index').map((r) => r.name),
    objects: found,
  };
}

const WORKER_SHOPEE_TRACKING_KEYS = new Set([
  'sp_atk',
  'xptdk',
  'uls_trackid',
  'smtt',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
  'af_siteid',
  'pid',
  'c',
  'af_click_lookback',
  'af_reengagement_window',
  'is_seller',
  'mmp_pid',
  '__classic__',
]);

function sanitizeShopeeProductItemWorker(raw, idx = 0, options = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const str = (val, maxLen) => String(val ?? '').slice(0, maxLen);
  const stripTracking = options.stripTrackingQueryParams !== false;
  const autoMarkEmpty = options.autoMarkEmptyTagAsFallbackGlobal !== false;

  const rawUrl = str(raw.productUrl, 900).trim();
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
  let productUrl = '';
  try {
    const parsed = new URL(rawUrl);
    const h = parsed.hostname.toLowerCase();
    const ok =
      h === 'shopee.co.id' ||
      h.endsWith('.shopee.co.id') ||
      h === 's.shopee.co.id' ||
      h === 'shope.ee' ||
      h === 'www.shope.ee' ||
      h === 'shp.ee' ||
      h === 'www.shp.ee' ||
      /^(?:[a-z0-9-]+\.)*shopee\.(?:sg|com\.my|co\.th|vn|ph)$/i.test(h) ||
      /^s\.shopee\.(?:sg|com\.my|co\.th|vn|ph)$/i.test(h);
    if (!ok) return null;
    if (stripTracking && !/^s\.shopee\.|^(?:www\.)?(?:shope|shp)\.ee$/i.test(h)) {
      const delKeys = [];
      parsed.searchParams.forEach((_, k) => {
        const lk = k.toLowerCase();
        if (WORKER_SHOPEE_TRACKING_KEYS.has(lk) || lk.startsWith('utm_') || lk.startsWith('af_')) {
          delKeys.push(k);
        }
      });
      for (const dk of delKeys) parsed.searchParams.delete(dk);
    }
    parsed.hash = '';
    productUrl = parsed.toString();
  } catch {
    return null;
  }

  const title = str(raw.title, 140).trim();
  if (!title) return null;
  const description = str(raw.description, 400).trim();
  const rawImg = str(raw.imageUrl, 900).trim();
  const imageUrl =
    rawImg && /^(https?:\/\/|\/)/i.test(rawImg) && !rawImg.startsWith('//') ? rawImg : '';

  const targetTags = [];
  const seenTag = new Set();
  const rawTags = Array.isArray(raw.targetTags)
    ? raw.targetTags
    : typeof raw.targetTags === 'string'
    ? raw.targetTags.split(',')
    : [];
  for (const t of rawTags) {
    const k = str(t, 64).trim().replace(/^#+/, '').toLowerCase();
    if (!k || seenTag.has(k)) continue;
    seenTag.add(k);
    targetTags.push(k);
    if (targetTags.length >= 25) break;
  }

  const id =
    str(raw.id, 48)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '') ||
    `shp-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
  const ctaLabel = str(raw.ctaLabel, 80).trim();
  const badge = str(raw.badge, 32).trim();
  const isFallbackGlobal =
    typeof raw.isFallbackGlobal === 'boolean'
      ? raw.isFallbackGlobal
      : autoMarkEmpty && targetTags.length === 0;

  return {
    id,
    enabled: raw.enabled !== false,
    productUrl,
    title,
    description,
    imageUrl,
    targetTags,
    ctaLabel,
    ...(badge ? { badge } : {}),
    isFallbackGlobal,
  };
}

function mapShopeeProductRowToItem(row, fallbackOrder = 0) {
  let targetTags = [];
  try {
    const parsed = JSON.parse(row.target_tags_json || '[]');
    if (Array.isArray(parsed)) targetTags = parsed.map((t) => String(t)).filter(Boolean);
  } catch {
    targetTags = [];
  }
  const sortOrder = Number(row.sort_order || fallbackOrder || 0);
  const badge = row.badge ? String(row.badge).trim() : '';
  return {
    id: String(row.id),
    ...(sortOrder >= 1 ? { catalogIndex: sortOrder } : {}),
    enabled: Number(row.enabled) !== 0,
    productUrl: String(row.product_url || ''),
    title: String(row.title || ''),
    description: String(row.description || ''),
    imageUrl: String(row.image_url || ''),
    targetTags,
    ctaLabel: row.cta_label !== undefined && row.cta_label !== null ? String(row.cta_label).trim() : '',
    ...(badge ? { badge } : {}),
    isFallbackGlobal: Number(row.is_fallback_global) === 1,
  };
}

const WORKER_SHOPEE_STOPWORDS = new Set([
  'di', 'ke', 'dari', 'yang', 'dan', 'atau', 'untuk', 'pada', 'dengan', 'ini', 'itu',
  'adalah', 'dalam', 'akan', 'juga', 'bisa', 'dapat', 'lebih', 'cek', 'lihat', 'promo',
  'produk', 'shopee', 'harga', 'beli', 'terbaik', 'murah', 'diskon', 'resmi', 'original',
  'ori', 'asli', 'baru', 'termurah', 'terlaris', 'berkualitas', 'super', 'premium', 'viral',
  'bagus', 'awet', 'tahan', 'lama', 'cocok', 'wajib', 'punya', 'rekomendasi', 'cod', 'flash',
  'sale', 'ready', 'stok', 'stock', 'garansi', 'toko', 'official', 'store', 'shop', 'gratis',
  'ongkir', 'free', 'shipping', 'seller', 'jual', 'sangat', 'paling', 'semua', 'setiap',
  'cara', 'buat', 'agar', 'supaya', 'saat', 'ketika', 'jika', 'bila', 'karena', 'sebagai',
  'oleh', 'serta', 'maupun', 'tanpa', 'sampai', 'hingga', 'antara', 'warna', 'hitam',
  'putih', 'merah', 'biru', 'hijau', 'kuning', 'abu', 'silver', 'gold', 'pink', 'ungu',
  'coklat', 'ukuran', 'size', 'mini', 'kecil', 'besar', 'panjang', 'pendek', 'tipe', 'seri',
  'versi', 'paket', 'lengkap', 'komplit', 'tahun', 'bulan', 'hari', 'jam', 'pcs', 'unit',
  'set', 'box', 'the', 'and', 'for', 'from', 'with', 'that', 'this', 'are', 'was', 'were',
  'have', 'has', 'can', 'will', 'you', 'your', 'our', 'new', 'top', 'hot', 'check', 'price',
  'view', 'deal', 'on', 'in', 'to', 'of', 'by', 'all', 'best', 'buy', 'guide',
]);

function extractShopeeTitleTokensWorker(raw) {
  const parts = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[-_]+/g, ' ')
    .split(/\s+/);
  const out = [];
  const seen = new Set();
  for (const w of parts) {
    if (!w || WORKER_SHOPEE_STOPWORDS.has(w) || /^\d+$/.test(w) || !/[a-z]/.test(w)) continue;
    if (w.length < 3 && !/^(?:ai|pc|tv|hp|ac|id)$/i.test(w)) continue;
    if (seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= 16) break;
  }
  return out;
}

function extractManualShopeeRefsFromMarkdownWorker(contentMd) {
  const refs = [];
  const seen = new Set();
  const src = String(contentMd || '');
  const pushRef = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || clean.toLowerCase() === 'auto' || seen.has(clean)) return;
    seen.add(clean);
    refs.push(clean);
  };
  const reColon = /:::(?:sh|shopee)\{([^}]*)\}/gi;
  let m;
  while ((m = reColon.exec(src)) !== null) {
    const idMatch = m[1].match(/\b(?:id|produk)\s*=\s*["']([^"']+)["']/i);
    if (idMatch) pushRef(idMatch[1]);
  }
  const reUnder = /(?:^|\n)___+[ \t]*(?:sh|shopee)([^\n]*)/gi;
  while ((m = reUnder.exec(src)) !== null) {
    const lineRest = String(m[1] || '').replace(/___+[ \t]*$/, '').trim();
    if (!lineRest) continue;
    const head = lineRest.split(/[|\uFF5C:]/)[0].trim();
    if (/^#/.test(head) || /^shp-/i.test(head)) pushRef(head);
  }
  return refs;
}

function extractNoteSearchProfileWorker(noteRow) {
  const rawMd = String(noteRow?.content_md || '');
  const manualRefs = extractManualShopeeRefsFromMarkdownWorker(rawMd);
  const publicText = rawMd
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/:::(?:locked|widget|sh|shopee)\b[\s\S]*?:::/gi, ' ')
    .replace(/(?:^|\n)___+[ \t]*(?:sh|shopee)\b[\s\S]*?(?:___+|$)/gi, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]+>/g, ' ');

  const combined = `${String(noteRow?.title || '')} ${publicText}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[-_]+/g, ' ');
  const words = combined.split(/\s+/).filter(Boolean);
  const wordSet = new Set();
  const prefixSet = new Set();
  for (const w of words) {
    wordSet.add(w);
    if (w.length >= 5 && !WORKER_SHOPEE_STOPWORDS.has(w) && /[a-z]/.test(w)) {
      prefixSet.add(w.slice(0, 5));
      if (w.length >= 6) prefixSet.add(w.slice(0, 6));
    }
  }

  let rawTags = [];
  try {
    const parsed = JSON.parse(noteRow?.tags_json || '[]');
    if (Array.isArray(parsed)) rawTags = parsed;
  } catch {
    rawTags = [];
  }
  const articleTags = rawTags
    .map((t) => String(t || '').trim().replace(/^#+/, '').toLowerCase().replace(/[-_]+/g, ' '))
    .filter(Boolean);
  const articleTagSet = new Set(articleTags);

  return {
    slug: String(noteRow?.slug || ''),
    wordSet,
    prefixSet,
    articleTags,
    articleTagSet,
    manualRefs,
  };
}

function matchWordInProfileWorker(profile, rawWord) {
  const w = String(rawWord || '').toLowerCase().trim();
  if (!w) return 0;
  if (profile.wordSet.has(w) || profile.wordSet.has(`${w}s`) || profile.wordSet.has(`${w}nya`)) {
    return 1;
  }
  if (w.length >= 5) {
    if (profile.prefixSet.has(w.slice(0, 5)) || (w.length >= 6 && profile.prefixSet.has(w.slice(0, 6)))) {
      return 0.8;
    }
  }
  return 0;
}

function scoreShopeeItemForNoteWorker(item, profile) {
  let tagScore = 0;
  let exactMatchCount = 0;
  const itemTags = (item.targetTags || [])
    .map((t) => String(t || '').trim().replace(/^#+/, '').toLowerCase().replace(/[-_]+/g, ' '))
    .filter(Boolean);

  if (itemTags.length > 0) {
    let matchedWeight = 0;
    let exactTagCount = 0;
    let partialTagCount = 0;
    for (const iTag of itemTags) {
      let tagMatch = 0;
      if (profile.articleTagSet.has(iTag)) {
        tagMatch = 1;
        exactTagCount += 1;
        exactMatchCount += 1;
      } else {
        const iWords = iTag.split(' ');
        const hasPartial = profile.articleTags.some(
          (aTag) =>
            aTag.includes(iTag) ||
            iTag.includes(aTag) ||
            iWords.some((w) => w.length >= 3 && aTag.split(' ').includes(w))
        );
        if (hasPartial) {
          tagMatch = 0.65;
          partialTagCount += 1;
        }
      }
      let bodyMatch = 0;
      const bWords = iTag.split(' ').filter(Boolean);
      if (bWords.length === 1) {
        bodyMatch = matchWordInProfileWorker(profile, bWords[0]);
        if (bodyMatch === 1) exactMatchCount += 1;
      } else if (bWords.length > 1) {
        let sum = 0;
        for (const bw of bWords) {
          const m = matchWordInProfileWorker(profile, bw);
          if (m === 1) exactMatchCount += 1;
          sum += m;
        }
        bodyMatch = sum / bWords.length;
      }
      matchedWeight += Math.max(tagMatch, bodyMatch);
    }
    const baseRatio = matchedWeight / Math.min(itemTags.length, 3);
    tagScore = Math.min(55, baseRatio * 55);
    if (exactTagCount >= 2) tagScore = Math.max(tagScore, 55);
    else if (exactTagCount === 1) tagScore = Math.max(tagScore, 45);
    else if (partialTagCount >= 1) tagScore = Math.max(tagScore, 32);
  }

  const titleTokens = extractShopeeTitleTokensWorker(`${item.title} ${item.ctaLabel}`);
  let bodyScore = 0;
  let exactBodyTokens = 0;
  let fuzzyBodyTokens = 0;
  if (titleTokens.length > 0) {
    let matchedWeight = 0;
    for (const tok of titleTokens) {
      const m = matchWordInProfileWorker(profile, tok);
      if (m === 1) {
        exactBodyTokens += 1;
        exactMatchCount += 1;
      } else if (m > 0) {
        fuzzyBodyTokens += 1;
      }
      matchedWeight += m;
    }
    bodyScore = Math.min(45, (matchedWeight / Math.min(titleTokens.length, 4)) * 45);
  }

  let floorScore = 0;
  if (exactBodyTokens >= 3) floorScore = 92;
  else if (exactBodyTokens === 2) floorScore = 80;
  else if (exactBodyTokens === 1) floorScore = 67;
  else if (fuzzyBodyTokens >= 3) floorScore = 84;
  else if (fuzzyBodyTokens === 2) floorScore = 74;
  else if (fuzzyBodyTokens === 1) floorScore = 65;

  const score = Math.min(100, Math.round(Math.max(tagScore + bodyScore, floorScore) * 10) / 10);
  return { score, exactMatchCount };
}

function resolveManualRefFromItemsWorker(items, rawRef) {
  const cleaned = String(rawRef || '').trim().replace(/^#+/, '').trim();
  if (!cleaned || cleaned.toLowerCase() === 'auto') return null;
  if (/^\d+$/.test(cleaned)) {
    const num = Number.parseInt(cleaned, 10);
    return items.find((it) => it.catalogIndex === num) || items[num - 1] || null;
  }
  const exact = items.find((it) => it.id === cleaned);
  if (exact) return exact;
  const needle = cleaned.toLowerCase();
  if (needle.length >= 2) {
    return (
      items.find(
        (it) =>
          it.title.toLowerCase().includes(needle) ||
          (it.targetTags || []).some((t) => String(t).toLowerCase().includes(needle))
      ) || null
    );
  }
  return null;
}

async function batchInsertShopeeProducts(env, rows) {
  const chunkSize = 35;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const stmts = slice.map((r) =>
      env.DB.prepare(
        `INSERT INTO shopee_products (
           id, sort_order, enabled, product_url, title, description, image_url,
           target_tags_json, cta_label, badge, is_fallback_global, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT(id) DO UPDATE SET
           sort_order = excluded.sort_order,
           enabled = excluded.enabled,
           product_url = excluded.product_url,
           title = excluded.title,
           description = excluded.description,
           image_url = excluded.image_url,
           target_tags_json = excluded.target_tags_json,
           cta_label = excluded.cta_label,
           badge = excluded.badge,
           is_fallback_global = excluded.is_fallback_global,
           updated_at = excluded.updated_at`
      ).bind(
        r.id,
        r.sortOrder,
        r.enabled ? 1 : 0,
        r.productUrl,
        r.title,
        r.description || '',
        r.imageUrl || '',
        JSON.stringify(r.targetTags || []),
        r.ctaLabel || '',
        r.badge || '',
        r.isFallbackGlobal ? 1 : 0,
        r.createdAt,
        r.updatedAt
      )
    );
    await env.DB.batch(stmts);
  }
}

async function saveHotPoolSnapshot(env, snapshot) {
  await ensureSiteConfigTable(env);
  await env.DB.prepare(
    `INSERT INTO site_config (id, config_json, updated_at)
     VALUES (?1, ?2, ?3)
     ON CONFLICT(id) DO UPDATE SET
       config_json = excluded.config_json,
       updated_at = excluded.updated_at`
  )
    .bind('shopee_hot_pool', JSON.stringify(snapshot), snapshot.builtAt || new Date().toISOString())
    .run();
}

async function rebuildShopeeHotPool(env) {
  await ensureShopeeProductsTable(env);
  await ensureSiteConfigTable(env);

  const countRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM shopee_products').first();
  const totalCount = Number(countRow?.cnt || 0);

  const { results: activeRows } = await env.DB.prepare(
    `SELECT * FROM shopee_products
     WHERE enabled = 1
     ORDER BY sort_order ASC, created_at ASC
     LIMIT ?1`
  )
    .bind(MAX_D1_SHOPEE_CATALOG)
    .all();

  const activeItems = (activeRows || []).map((row, idx) => mapShopeeProductRowToItem(row, idx + 1));
  const nowIso = new Date().toISOString();

  if (activeItems.length === 0) {
    const emptySnap = {
      items: [],
      totalCount,
      activeCount: 0,
      hotPoolLimit: SHOPEE_HOT_POOL_LIMIT,
      popularNotesCount: 0,
      recentNotesCount: 0,
      builtAt: nowIso,
    };
    await saveHotPoolSnapshot(env, emptySnap);
    return emptySnap;
  }

  // 1. Ambil 20 artikel terbit terbaru
  const { results: recentNoteRows } = await env.DB.prepare(
    `SELECT slug, title, content_md, tags_json, updated_at
     FROM notes
     WHERE status = 'published'
     ORDER BY updated_at DESC
     LIMIT ?1`
  )
    .bind(SHOPEE_HOT_POOL_RECENT_NOTES)
    .all();

  const targetNoteMap = new Map();
  let recentNotesCount = 0;
  for (const nr of recentNoteRows || []) {
    const slug = String(nr.slug || '').trim();
    if (!slug) continue;
    targetNoteMap.set(slug, { row: nr, hits: 0, isRecent: true, isPopular: false });
    recentNotesCount += 1;
  }

  // 2. Ambil hingga 50 artikel terpopuler (gabungan page_views + page_views_daily_archive)
  let popularSlugs = [];
  try {
    await ensurePageViewsArchiveTable(env);
    const { results: popRows } = await env.DB.prepare(
      `SELECT slug, SUM(cnt) AS total_hits FROM (
         SELECT slug, COUNT(*) AS cnt FROM page_views WHERE viewer_type = 'human' GROUP BY slug
         UNION ALL
         SELECT slug, SUM(hit_count) AS cnt FROM page_views_daily_archive WHERE viewer_type = 'human' GROUP BY slug
       )
       GROUP BY slug
       ORDER BY total_hits DESC
       LIMIT 80`
    ).all();
    popularSlugs = (popRows || []).filter((r) => r.slug && !String(r.slug).startsWith('__'));
  } catch {
    popularSlugs = [];
  }

  let popularNotesCount = 0;
  const missingPopularSlugs = [];
  for (const pr of popularSlugs) {
    const slug = String(pr.slug || '').trim();
    const hits = Number(pr.total_hits || 0);
    if (!slug) continue;
    if (targetNoteMap.has(slug)) {
      const entry = targetNoteMap.get(slug);
      entry.hits = hits;
      entry.isPopular = true;
      popularNotesCount += 1;
    } else if (missingPopularSlugs.length < SHOPEE_HOT_POOL_POPULAR_NOTES) {
      missingPopularSlugs.push({ slug, hits });
    }
  }

  if (missingPopularSlugs.length > 0) {
    const placeholders = missingPopularSlugs.map((_, i) => `?${i + 1}`).join(', ');
    const { results: popNoteRows } = await env.DB.prepare(
      `SELECT slug, title, content_md, tags_json, updated_at
       FROM notes
       WHERE status = 'published' AND slug IN (${placeholders})`
    )
      .bind(...missingPopularSlugs.map((x) => x.slug))
      .all();

    const hitsBySlug = new Map(missingPopularSlugs.map((x) => [x.slug, x.hits]));
    for (const nr of popNoteRows || []) {
      const slug = String(nr.slug || '').trim();
      if (!slug || popularNotesCount >= SHOPEE_HOT_POOL_POPULAR_NOTES) continue;
      if (!targetNoteMap.has(slug)) {
        targetNoteMap.set(slug, {
          row: nr,
          hits: hitsBySlug.get(slug) || 0,
          isRecent: false,
          isPopular: true,
        });
        popularNotesCount += 1;
      }
    }
  }

  // Jika blog masih baru (views sedikit), lengkapi dengan artikel terbit tambahan hingga maks 70
  if (targetNoteMap.size < SHOPEE_HOT_POOL_LIMIT) {
    const { results: extraRows } = await env.DB.prepare(
      `SELECT slug, title, content_md, tags_json, updated_at
       FROM notes
       WHERE status = 'published'
       ORDER BY updated_at DESC
       LIMIT ?1`
    )
      .bind(SHOPEE_HOT_POOL_LIMIT)
      .all();
    for (const nr of extraRows || []) {
      const slug = String(nr.slug || '').trim();
      if (!slug || targetNoteMap.has(slug)) continue;
      targetNoteMap.set(slug, { row: nr, hits: 0, isRecent: false, isPopular: false });
      if (targetNoteMap.size >= SHOPEE_HOT_POOL_LIMIT) break;
    }
  }

  const targetNotes = Array.from(targetNoteMap.values()).sort((a, b) => {
    if (a.isPopular !== b.isPopular) return a.isPopular ? -1 : 1;
    if (b.hits !== a.hits) return b.hits - a.hits;
    return String(b.row.updated_at || '').localeCompare(String(a.row.updated_at || ''));
  });

  const selectedMap = new Map();
  const addSelected = (item) => {
    if (!item || selectedMap.has(item.id) || selectedMap.size >= SHOPEE_HOT_POOL_LIMIT) return false;
    selectedMap.set(item.id, item);
    return true;
  };

  // Hitung profil & skor lintas target artikel (maks 70 artikel)
  const noteProfiles = targetNotes.map((entry) => ({
    ...entry,
    profile: extractNoteSearchProfileWorker(entry.row),
    ranked: [],
  }));

  // 3. Prioritaskan item yang dirujuk langsung oleh shortcode manual (___sh #...___ / :::sh)
  for (const np of noteProfiles) {
    for (const ref of np.profile.manualRefs) {
      if (selectedMap.size >= 15) break;
      const resolved = resolveManualRefFromItemsWorker(activeItems, ref);
      if (resolved) addSelected(resolved);
    }
  }

  // 4. Amankan hingga 5 item Cadangan Global (fallback_global)
  let fallbackPicked = 0;
  for (const item of activeItems) {
    if (!item.isFallbackGlobal) continue;
    if (addSelected(item)) {
      fallbackPicked += 1;
      if (fallbackPicked >= 5) break;
    }
  }

  // 5. Skoring 1x pass & Round-Robin Coverage untuk memastikan 50 populer + 20 terkini terwakili
  const aggregateScoreById = new Map();
  for (const np of noteProfiles) {
    const scored = [];
    for (const item of activeItems) {
      const res = scoreShopeeItemForNoteWorker(item, np.profile);
      if (res.score >= 65) {
        scored.push({ item, score: res.score, exactMatchCount: res.exactMatchCount });
        aggregateScoreById.set(
          item.id,
          (aggregateScoreById.get(item.id) || 0) + res.score * (np.isPopular ? 1.5 : 1.1)
        );
      }
    }
    scored.sort((a, b) => b.score - a.score || b.exactMatchCount - a.exactMatchCount);
    np.ranked = scored;
  }

  // Pass A & Pass B: tiap artikel target mendapat minimal 1-2 produk skor tertinggi
  for (let pass = 0; pass < 2 && selectedMap.size < SHOPEE_HOT_POOL_LIMIT; pass++) {
    for (const np of noteProfiles) {
      if (selectedMap.size >= SHOPEE_HOT_POOL_LIMIT) break;
      for (const cand of np.ranked) {
        if (!selectedMap.has(cand.item.id)) {
          addSelected(cand.item);
          break;
        }
      }
    }
  }

  // 6. Isi sisa slot hingga 70 dengan produk skor agregat tertinggi, lalu activeItems berurutan
  if (selectedMap.size < SHOPEE_HOT_POOL_LIMIT) {
    const byAgg = [...aggregateScoreById.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => activeItems.find((it) => it.id === id))
      .filter(Boolean);
    for (const it of byAgg) {
      if (selectedMap.size >= SHOPEE_HOT_POOL_LIMIT) break;
      addSelected(it);
    }
  }
  if (selectedMap.size < SHOPEE_HOT_POOL_LIMIT) {
    for (const it of activeItems) {
      if (selectedMap.size >= SHOPEE_HOT_POOL_LIMIT) break;
      addSelected(it);
    }
  }

  const hotPoolSnap = {
    items: Array.from(selectedMap.values()),
    totalCount,
    activeCount: activeItems.length,
    hotPoolLimit: SHOPEE_HOT_POOL_LIMIT,
    popularNotesCount,
    recentNotesCount,
    builtAt: nowIso,
  };
  await saveHotPoolSnapshot(env, hotPoolSnap);
  return hotPoolSnap;
}

async function migrateLegacyShopeeItemsIfEmpty(env, legacyShopeeRotator) {
  await ensureShopeeProductsTable(env);
  const cntRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM shopee_products').first();
  if (Number(cntRow?.cnt || 0) > 0) return false;
  const legacyItems = Array.isArray(legacyShopeeRotator?.items) ? legacyShopeeRotator.items : [];
  if (legacyItems.length === 0) return false;

  const nowIso = new Date().toISOString();
  const rows = [];
  for (let i = 0; i < Math.min(legacyItems.length, MAX_D1_SHOPEE_CATALOG); i++) {
    const clean = sanitizeShopeeProductItemWorker(legacyItems[i], i, legacyShopeeRotator);
    if (!clean) continue;
    rows.push({
      ...clean,
      sortOrder: rows.length + 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }
  if (rows.length === 0) return false;
  await batchInsertShopeeProducts(env, rows);
  await rebuildShopeeHotPool(env);
  return true;
}

async function getHotPoolSnapshotSafe(env, { refreshIfStale = true } = {}) {
  await ensureSiteConfigTable(env);
  const row = await env.DB.prepare('SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1')
    .bind('shopee_hot_pool')
    .first();
  let snap = null;
  if (row && row.config_json) {
    try {
      snap = JSON.parse(row.config_json);
    } catch {
      snap = null;
    }
  }
  if (!snap) {
    return await rebuildShopeeHotPool(env);
  }
  if (refreshIfStale && Number(snap.totalCount || 0) > 0) {
    const builtMs = snap.builtAt ? Date.parse(snap.builtAt) : 0;
    if (!Number.isFinite(builtMs) || Date.now() - builtMs > SHOPEE_HOT_POOL_TTL_MS) {
      return await rebuildShopeeHotPool(env);
    }
  }
  return snap;
}

async function resolveShopeeMatchForNoteWorker(env, slug, refs = []) {
  await ensureShopeeProductsTable(env);
  const { results: activeRows } = await env.DB.prepare(
    `SELECT * FROM shopee_products
     WHERE enabled = 1
     ORDER BY sort_order ASC, created_at ASC
     LIMIT ?1`
  )
    .bind(MAX_D1_SHOPEE_CATALOG)
    .all();
  const activeItems = (activeRows || []).map((r, idx) => mapShopeeProductRowToItem(r, idx + 1));
  if (activeItems.length === 0) {
    return { items: [], catalogTotal: 0 };
  }

  const pickedMap = new Map();
  const addPicked = (it) => {
    if (it && !pickedMap.has(it.id)) pickedMap.set(it.id, it);
  };

  for (const ref of refs.slice(0, 12)) {
    const resolved = resolveManualRefFromItemsWorker(activeItems, ref);
    if (resolved) addPicked(resolved);
  }

  if (slug) {
    const noteRow = await env.DB.prepare(
      `SELECT slug, title, content_md, tags_json
       FROM notes
       WHERE slug = ?1 AND status = 'published'
       LIMIT 1`
    )
      .bind(slug)
      .first();
    if (noteRow) {
      const profile = extractNoteSearchProfileWorker(noteRow);
      for (const mRef of profile.manualRefs) {
        const resolved = resolveManualRefFromItemsWorker(activeItems, mRef);
        if (resolved) addPicked(resolved);
      }
      const scored = [];
      for (const item of activeItems) {
        const res = scoreShopeeItemForNoteWorker(item, profile);
        if (res.score >= 65) {
          scored.push({ item, score: res.score, exactMatchCount: res.exactMatchCount });
        }
      }
      scored.sort((a, b) => b.score - a.score || b.exactMatchCount - a.exactMatchCount);
      for (const cand of scored.slice(0, 3)) {
        addPicked(cand.item);
      }
      if (scored.length === 0) {
        const fallback = activeItems.find((it) => it.isFallbackGlobal) || activeItems[0];
        if (fallback) addPicked(fallback);
      }
    }
  }

  return {
    items: Array.from(pickedMap.values()).slice(0, 8),
    catalogTotal: activeItems.length,
  };
}

async function purgeShopeeMatchCacheForSlug(request, env, slug) {
  try {
    if (typeof caches === 'undefined' || !caches.default || !slug) return;
    const workerOrigin = new URL(request.url).origin;
    await caches.default.delete(
      new Request(`${workerOrigin}/api/shopee/match?slug=${encodeURIComponent(slug)}`)
    );
  } catch {
    // ignore cache purge errors
  }
}

const DEFAULT_COMMENTS_CONFIG = {
  enabled: true,
  moderationMode: 'strict-pending',
  minChars: 40,
  minWords: 6,
  maxChars: 1200,
  maxCommentsPerHour: 3,
  strictSeoValueFilter: true,
  blockAllLinksAndContacts: true,
  includeInJsonLd: true,
  requireTurnstile: true,
  turnstileSiteKey: '',
  customBlockedWords: '',
  lockedSlugs: [],
};

function sanitizeCommentsConfigPayload(rawComments, existingComments = {}) {
  const base = {
    ...DEFAULT_COMMENTS_CONFIG,
    ...(existingComments && typeof existingComments === 'object' ? existingComments : {}),
  };
  const src = rawComments && typeof rawComments === 'object' ? rawComments : {};
  const clampInt = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  const out = { ...base };
  if ('enabled' in src) out.enabled = Boolean(src.enabled);
  if ('moderationMode' in src) {
    out.moderationMode =
      src.moderationMode === 'auto-clean' || src.moderationMode === 'frozen'
        ? src.moderationMode
        : 'strict-pending';
  }
  if ('minChars' in src) out.minChars = clampInt(src.minChars, 20, 200, 40);
  if ('minWords' in src) out.minWords = clampInt(src.minWords, 3, 30, 6);
  if ('maxChars' in src) {
    out.maxChars = clampInt(src.maxChars, Math.max(out.minChars + 40, 200), 2500, 1200);
  }
  if ('maxCommentsPerHour' in src) {
    out.maxCommentsPerHour = clampInt(src.maxCommentsPerHour, 1, 20, 3);
  }
  if ('strictSeoValueFilter' in src) out.strictSeoValueFilter = Boolean(src.strictSeoValueFilter);
  if ('blockAllLinksAndContacts' in src) {
    out.blockAllLinksAndContacts = Boolean(src.blockAllLinksAndContacts);
  }
  if ('includeInJsonLd' in src) out.includeInJsonLd = Boolean(src.includeInJsonLd);
  if ('requireTurnstile' in src) out.requireTurnstile = Boolean(src.requireTurnstile);
  if ('turnstileSiteKey' in src) {
    const cleanKey = String(src.turnstileSiteKey || '')
      .trim()
      .slice(0, 120);
    out.turnstileSiteKey = /^[a-zA-Z0-9_-]*$/.test(cleanKey) ? cleanKey : '';
  }
  if ('customBlockedWords' in src) {
    out.customBlockedWords = String(src.customBlockedWords || '').slice(0, 2000);
  }
  if ('lockedSlugs' in src) {
    const list = Array.isArray(src.lockedSlugs) ? src.lockedSlugs : [];
    const unique = [];
    const seen = new Set();
    for (const item of list) {
      const slug = String(item || '').trim().toLowerCase();
      if (!slug || !isValidSlug(slug) || seen.has(slug)) continue;
      seen.add(slug);
      unique.push(slug);
      if (unique.length >= 200) break;
    }
    out.lockedSlugs = unique;
  }
  return out;
}

function sanitizeSiteConfigPayload(raw, existing = {}) {
  const prevSite = existing && typeof existing.site === 'object' && existing.site ? existing.site : {};
  const prevAdsense =
    existing && typeof existing.adsense === 'object' && existing.adsense ? existing.adsense : {};
  const prevComments =
    existing && typeof existing.comments === 'object' && existing.comments ? existing.comments : {};

  const srcSite = raw && typeof raw.site === 'object' && raw.site ? raw.site : {};
  const srcAdsense = raw && typeof raw.adsense === 'object' && raw.adsense ? raw.adsense : {};
  const srcComments = raw && typeof raw.comments === 'object' && raw.comments ? raw.comments : {};

  const str = (val, maxLen) => String(val ?? '').slice(0, maxLen);

  const site = { ...prevSite };
  if ('title' in srcSite) site.title = str(srcSite.title, 160);
  if ('logoText' in srcSite) site.logoText = str(srcSite.logoText, 120);
  if ('heroTitle' in srcSite) site.heroTitle = str(srcSite.heroTitle, 220);
  if ('heroTitleMode' in srcSite) {
    site.heroTitleMode =
      srcSite.heroTitleMode === 'auto-article-quote' ? 'auto-article-quote' : 'manual';
  }
  if ('heroTitleRotationInterval' in srcSite) {
    const rawInt = String(srcSite.heroTitleRotationInterval || '').trim();
    site.heroTitleRotationInterval =
      rawInt === '30s' ||
      rawInt === '5m' ||
      rawInt === '1h' ||
      rawInt === '24h' ||
      rawInt === 'per-visit'
        ? rawInt
        : '1h';
  }
  if ('description' in srcSite) site.description = str(srcSite.description, 500);
  if ('author' in srcSite) site.author = str(srcSite.author, 120);
  if ('baseUrl' in srcSite) site.baseUrl = str(srcSite.baseUrl, 300).trim().replace(/\/+$/, '');
  if ('language' in srcSite) site.language = srcSite.language === 'en-US' ? 'en-US' : 'id-ID';
  if ('palette' in srcSite) site.palette = str(srcSite.palette, 64);
  if ('paletteMode' in srcSite) site.paletteMode = srcSite.paletteMode === 'dark' ? 'dark' : 'light';
  if ('logoStyle' in srcSite) site.logoStyle = str(srcSite.logoStyle, 64);
  if ('logoFont' in srcSite) site.logoFont = str(srcSite.logoFont, 40);
  if ('logoSlogan' in srcSite) site.logoSlogan = str(srcSite.logoSlogan, 160);
  if ('logoSloganLayout' in srcSite) site.logoSloganLayout = str(srcSite.logoSloganLayout, 40);
  if ('logoSloganFont' in srcSite) site.logoSloganFont = str(srcSite.logoSloganFont, 40);
  if ('logoWordmarkMode' in srcSite) site.logoWordmarkMode = str(srcSite.logoWordmarkMode, 40);
  if ('readingFontPreset' in srcSite) {
    const rawPreset = str(srcSite.readingFontPreset, 24).trim();
    site.readingFontPreset =
      rawPreset === 'pelajar' ||
      rawPreset === 'mahasiswa' ||
      rawPreset === 'dewasa' ||
      rawPreset === 'manula'
        ? rawPreset
        : 'mahasiswa';
  }
  if ('faviconUrl' in srcSite) {
    const rawFav = str(srcSite.faviconUrl, 190000).trim();
    if (
      rawFav &&
      (/^(https?:\/\/|\/)/i.test(rawFav) ||
        /^data:image\/(?:x-icon|vnd\.microsoft\.icon|png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
          rawFav
        ))
    ) {
      site.faviconUrl = rawFav;
    } else {
      site.faviconUrl = '';
    }
  }
  if ('showHeroKicker' in srcSite) site.showHeroKicker = Boolean(srcSite.showHeroKicker);
  if ('heroKicker' in srcSite) site.heroKicker = str(srcSite.heroKicker, 240);
  if ('heroStyle' in srcSite) site.heroStyle = str(srcSite.heroStyle, 64);
  if ('heroFont' in srcSite) site.heroFont = str(srcSite.heroFont, 40);
  if ('heroHighlight' in srcSite) site.heroHighlight = str(srcSite.heroHighlight, 120);
  if ('heroAccentOverride' in srcSite) {
    const rawHex = str(srcSite.heroAccentOverride, 16).trim();
    site.heroAccentOverride = /^#[0-9a-fA-F]{3,6}$/.test(rawHex) ? rawHex.toLowerCase() : '';
  }
  if ('heroBgImageUrl' in srcSite) {
    const rawImg = str(srcSite.heroBgImageUrl, 1200).trim();
    site.heroBgImageUrl =
      rawImg && /^(https?:\/\/|\/)/i.test(rawImg) ? rawImg : '';
  }
  if ('notesPerPage' in srcSite) {
    const n = Number(srcSite.notesPerPage);
    site.notesPerPage = Number.isFinite(n) && n >= 2 && n <= 50 ? Math.round(n) : 5;
  }
  if ('articleTocLayout' in srcSite) {
    const rawLayout = srcSite.articleTocLayout;
    site.articleTocLayout =
      rawLayout === 'sidebar-left' || rawLayout === 'horizontal' ? rawLayout : 'sidebar-right';
  }
  if ('showArticleToc' in srcSite) {
    site.showArticleToc = Boolean(srcSite.showArticleToc);
  }
  if ('showInlineRelated' in srcSite) {
    site.showInlineRelated = Boolean(srcSite.showInlineRelated);
  }
  if ('tagVisibilityRules' in srcSite) {
    site.tagVisibilityRules = normalizeTagVisibilityRulesWorker(srcSite.tagVisibilityRules);
  }
  if ('footerCopyright' in srcSite) site.footerCopyright = str(srcSite.footerCopyright, 160);
  if ('footerWhatsapp' in srcSite) site.footerWhatsapp = str(srcSite.footerWhatsapp, 40);
  if ('frontpageOgImage' in srcSite) {
    const rawOg = str(srcSite.frontpageOgImage, 1200).trim();
    site.frontpageOgImage = rawOg && /^(https?:\/\/|\/)/i.test(rawOg) ? rawOg : '';
  }
  if ('frontpageOgSignature' in srcSite) {
    site.frontpageOgSignature = str(srcSite.frontpageOgSignature, 1500);
  }
  if ('frontpageSeoTitle' in srcSite) {
    site.frontpageSeoTitle = str(srcSite.frontpageSeoTitle, 220);
  }
  if ('frontpageOgTitle' in srcSite) {
    site.frontpageOgTitle = str(srcSite.frontpageOgTitle, 220);
  }
  if ('frontpageSeoDescription' in srcSite) {
    site.frontpageSeoDescription = str(srcSite.frontpageSeoDescription, 500);
  }
  if ('frontpageSocialHook' in srcSite) {
    site.frontpageSocialHook = str(srcSite.frontpageSocialHook, 500);
  }
  if ('tagDescriptions' in srcSite && srcSite.tagDescriptions && typeof srcSite.tagDescriptions === 'object' && !Array.isArray(srcSite.tagDescriptions)) {
    const cleanTagDescs = {};
    for (const [rawKey, rawVal] of Object.entries(srcSite.tagDescriptions)) {
      const k = str(rawKey, 80).trim().replace(/^#+/, '').toLowerCase().slice(0, 64);
      if (!k) continue;
      const v = str(rawVal, 1200).trim();
      if (!v) continue;
      cleanTagDescs[k] = v;
      if (Object.keys(cleanTagDescs).length >= 100) break;
    }
    site.tagDescriptions = cleanTagDescs;
  }
  if ('tagArchiveForceShow' in srcSite && Array.isArray(srcSite.tagArchiveForceShow)) {
    const seenForced = new Set();
    const cleanForced = [];
    for (const rawItem of srcSite.tagArchiveForceShow) {
      const k = str(rawItem, 80).trim().replace(/^#+/, '').toLowerCase().slice(0, 64);
      if (!k || seenForced.has(k)) continue;
      seenForced.add(k);
      cleanForced.push(k);
      if (cleanForced.length >= 200) break;
    }
    site.tagArchiveForceShow = cleanForced;
  }
  if ('bannerRotator' in srcSite) {
    const cleanRotator = sanitizeBannerRotatorPayload(srcSite.bannerRotator);
    if (cleanRotator) site.bannerRotator = cleanRotator;
  }
  if ('shopeeRotator' in srcSite) {
    const cleanShopee = sanitizeShopeeRotatorPayload(srcSite.shopeeRotator);
    if (cleanShopee) site.shopeeRotator = cleanShopee;
  }
  if ('customSnippets' in srcSite && srcSite.customSnippets && typeof srcSite.customSnippets === 'object') {
    const cs = srcSite.customSnippets;
    site.customSnippets = {
      enabled: Boolean(cs.enabled),
      publicOnly: cs.publicOnly !== false,
      headHtml: str(cs.headHtml, 16000),
      bodyHtml: str(cs.bodyHtml, 16000),
    };
  }

  const adsense = { ...prevAdsense };
  if ('publisherId' in srcAdsense) adsense.publisherId = str(srcAdsense.publisherId, 64).trim();
  if ('enableVerificationScript' in srcAdsense) {
    adsense.enableVerificationScript = Boolean(srcAdsense.enableVerificationScript);
  }
  if ('enableCookieNotice' in srcAdsense) {
    adsense.enableCookieNotice = Boolean(srcAdsense.enableCookieNotice);
  }
  if ('contactEmail' in srcAdsense) adsense.contactEmail = str(srcAdsense.contactEmail, 160);
  if ('contactPhone' in srcAdsense) adsense.contactPhone = str(srcAdsense.contactPhone, 40);
  if ('location' in srcAdsense) adsense.location = str(srcAdsense.location, 160);
  if ('legalEntityName' in srcAdsense) adsense.legalEntityName = str(srcAdsense.legalEntityName, 160);
  if ('aboutBio' in srcAdsense) adsense.aboutBio = str(srcAdsense.aboutBio, 4000);
  if ('contactNote' in srcAdsense) adsense.contactNote = str(srcAdsense.contactNote, 2000);
  if ('customPrivacyExtra' in srcAdsense) {
    adsense.customPrivacyExtra = str(srcAdsense.customPrivacyExtra, 4000);
  }
  if ('lastUpdated' in srcAdsense) adsense.lastUpdated = str(srcAdsense.lastUpdated, 32);
  if ('manualAds' in srcAdsense && srcAdsense.manualAds && typeof srcAdsense.manualAds === 'object') {
    const m = srcAdsense.manualAds;
    const sanitizeSlot = (rawSlot, defaultFormat) => {
      const s = rawSlot && typeof rawSlot === 'object' ? rawSlot : {};
      const digits = String(s.slotId || '').replace(/\D/g, '');
      const cleanSlotId = digits.length >= 6 && digits.length <= 20 ? digits : '';
      const validFormat =
        s.format === 'display-responsive' || s.format === 'in-article' || s.format === 'multiplex'
          ? s.format
          : defaultFormat;
      return {
        enabled: Boolean(s.enabled),
        slotId: cleanSlotId,
        format: validFormat,
        customHtml: str(s.customHtml, 4000),
      };
    };
    adsense.manualAds = {
      enabled: Boolean(m.enabled),
      approvedByAdsense: Boolean(m.approvedByAdsense),
      topArticle: sanitizeSlot(m.topArticle, 'display-responsive'),
      midArticle: sanitizeSlot(m.midArticle, 'in-article'),
      bottomArticle: sanitizeSlot(m.bottomArticle, 'display-responsive'),
    };
  }
  if (
    'heroArticleAd' in srcAdsense &&
    srcAdsense.heroArticleAd &&
    typeof srcAdsense.heroArticleAd === 'object'
  ) {
    const h = srcAdsense.heroArticleAd;
    const digits = String(h.slotId || '').replace(/\D/g, '');
    const cleanSlotId = digits.length >= 6 && digits.length <= 20 ? digits : '';
    const validMode =
      h.mode === 'adsense' || h.mode === 'custom' || h.mode === 'rotated-both' || h.mode === 'off'
        ? h.mode
        : 'off';
    const validFormat =
      h.format === 'display-responsive' || h.format === 'in-article' || h.format === 'multiplex'
        ? h.format
        : 'display-responsive';
    const rawSlots = Array.isArray(h.customSlots) ? h.customSlots : [];
    const customSlots = [];
    for (let i = 0; i < 10; i++) {
      const slotNum = i + 1;
      const found = rawSlots.find((s) => s && Number(s.id) === slotNum) || rawSlots[i];
      const sObj = found && typeof found === 'object' ? found : {};
      customSlots.push({
        id: slotNum,
        enabled: Boolean(sObj.enabled),
        name: str(sObj.name, 60),
        label: str(sObj.label, 40).trim(),
        html: str(sObj.html, 8000),
      });
    }
    adsense.heroArticleAd = {
      enabled: Boolean(h.enabled),
      mode: validMode,
      rotationOrder: h.rotationOrder === 'random' ? 'random' : 'sequential',
      slotId: cleanSlotId,
      format: validFormat,
      customHtml: str(h.customHtml, 8000),
      customLabel: str(h.customLabel, 40).trim(),
      customSlots,
    };
  }

  const comments = sanitizeCommentsConfigPayload(srcComments, prevComments);

  return { site, adsense, comments };
}

function stripLockedForSeoWorker(md) {
  return String(md || '').replace(
    /^:::(?:locked|widget)[^\n]*\n[\s\S]*?^:::\s*$/gm,
    ''
  );
}

function markdownToSnippetWorker(md, maxLen = 190) {
  const plain = stripLockedForSeoWorker(md)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.length <= maxLen) return plain;
  const sliced = plain.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?]+$/, '')}…`;
}

function stripOuterQuotesWorker(val) {
  let clean = String(val || '')
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  while (
    clean.length >= 2 &&
    ((clean.startsWith('"') && clean.endsWith('"')) ||
      (clean.startsWith("'") && clean.endsWith("'")) ||
      (clean.startsWith('“') && clean.endsWith('”')) ||
      (clean.startsWith('‘') && clean.endsWith('’')))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean;
}

function clampSentenceWorker(text, maxLen) {
  const clean = stripOuterQuotesWorker(text);
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, Math.max(12, maxLen - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?\-"'“”‘’]+$/, '')}…`;
}

function slugifyTocTitleWorker(title) {
  const cleaned = String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleaned.length <= 80) return cleaned;
  const sliced = cleaned.slice(0, 80);
  const lastHyphen = sliced.lastIndexOf('-');
  return (lastHyphen >= 40 ? sliced.slice(0, lastHyphen) : sliced).replace(/-+$/g, '');
}

function clampTocTitleRtrimWorker(raw, maxLen) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const limit = Math.max(16, maxLen - 1);
  const sliced = clean.slice(0, limit).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  const wordBounded = lastSpace >= Math.floor(limit * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  const rtrimmed = wordBounded.replace(/[\s.,;:!?/\\\-–—([{"'`‘“]+$/u, '').trimEnd();
  return `${rtrimmed || sliced.trimEnd()}…`;
}

function cleanInlineMdForTocWorker(raw) {
  return String(raw || '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasLeadInColonForTocWorker(raw) {
  const rtrimmed = String(raw || '').replace(/\s+/g, ' ').trimEnd();
  if (!rtrimmed) return false;
  const withoutUrlsAndTimes = rtrimmed
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  return withoutUrlsAndTimes.includes(':');
}

function endsWithLeadInColonForTocWorker(raw) {
  const rtrimmed = String(raw || '').replace(/\s+/g, ' ').trimEnd();
  if (!rtrimmed) return false;
  const withoutUrlsAndTimes = rtrimmed
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  return /:\s*$/.test(withoutUrlsAndTimes);
}

function extractEmphasizedSubPointFromMdLineWorker(trimmedLine) {
  const line = String(trimmedLine || '').trim();
  if (!line) return null;

  let tag = null;
  let innerRaw = '';
  let colonOutside = false;

  if (/^<(?:b|strong|em)(?:\s|>)/i.test(line)) {
    const m = line.match(/^<(b|strong|em)(?:\s[^>]*)?>([\s\S]*?)<\/\1>(?:\s*(:))?/i);
    if (!m) return null;
    tag = m[1].toLowerCase();
    innerRaw = m[2];
    colonOutside = Boolean(m[3]);
  } else if (/^(?:\*\*\*|___)/.test(line)) {
    const m = line.match(/^(\*\*\*|___)(?!\s)([^\n]+?)\1(?:\s*(:))?/);
    if (!m || /\s$/.test(m[2])) return null;
    tag = 'em';
    innerRaw = m[2];
    colonOutside = Boolean(m[3]);
  } else if (/^(?:\*\*|__)/.test(line)) {
    const m = line.startsWith('**')
      ? line.match(/^\*\*(?!\s)([^\n]+?)\*\*(?!\*)(?:\s*(:))?/)
      : line.match(/^__(?!\s)([^\n]+?)__(?!_)(?:\s*(:))?/);
    if (!m || /\s$/.test(m[1])) return null;
    tag = 'strong';
    innerRaw = m[1];
    colonOutside = Boolean(m[2]);
  } else if (/^(?:\*|_)/.test(line)) {
    const m = line.startsWith('*')
      ? line.match(/^\*(?!\s)((?:\*\*[^\n]+?\*\*|[^\n*])+?)\*(?!\*)(?:\s*(:))?/)
      : line.match(/^_(?!\s)((?:__[^\n]+?__|[^\n_])+?)_(?!_)(?:\s*(:))?/);
    if (!m || /\s$/.test(m[1])) return null;
    tag = 'em';
    innerRaw = m[1];
    colonOutside = Boolean(m[2]);
  }

  if (!tag || !innerRaw) return null;
  const cleanText = cleanInlineMdForTocWorker(innerRaw);
  if (!cleanText) return null;

  const withoutUrlsAndTimes = cleanText
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  const colonInside = /:\s*$/.test(withoutUrlsAndTimes);
  if (!colonInside && !colonOutside) return null;

  const seed = cleanText.replace(/[:\s]+$/u, '').trimEnd();
  if (!seed || seed.length > 140) return null;
  return { tag, seed };
}

function extractPublicTocItemsForSeoWorker(contentMd) {
  const publicMd = stripLockedForSeoWorker(contentMd).replace(/\r\n/g, '\n');
  if (!publicMd) return [];
  const lines = publicMd.split('\n');
  const blocks = [];
  let inCodeFence = false;
  let quoteBuf = [];
  let paraBuf = [];
  let inUl = false;
  let inNestedSublist = false;
  let ulDirectLis = [];

  const flushQuoteBlock = () => {
    if (quoteBuf.length === 0) return;
    blocks.push({ type: 'quote', lines: quoteBuf });
    quoteBuf = [];
  };

  const flushParaBlock = () => {
    if (paraBuf.length === 0) return;
    blocks.push({ type: 'para', lines: paraBuf });
    paraBuf = [];
  };

  const flushUlBlock = () => {
    if (!inUl) return;
    if (ulDirectLis.length > 0) {
      blocks.push({ type: 'ul', directLis: ulDirectLis });
    }
    inUl = false;
    inNestedSublist = false;
    ulDirectLis = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:```|~~~)/.test(trimmed)) {
      flushUlBlock();
      flushParaBlock();
      flushQuoteBlock();
      inCodeFence = !inCodeFence;
      blocks.push({ type: 'other' });
      continue;
    }
    if (inCodeFence) continue;

    if (!trimmed) {
      flushQuoteBlock();
      flushParaBlock();
      if (inUl) {
        inNestedSublist = false;
      }
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushUlBlock();
      flushParaBlock();
      const qContent = trimmed.replace(/^>\s?/, '').trim();
      if (qContent) quoteBuf.push(qContent);
      continue;
    }
    flushQuoteBlock();

    const hMatch = trimmed.match(/^(#{2,6})\s+(.+?)\s*#*$/);
    if (hMatch) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({
        type: 'heading',
        depth: Math.max(0, Math.min(4, hMatch[1].length - 2)),
        tag: `h${hMatch[1].length}`,
        raw: hMatch[2],
      });
      continue;
    }

    if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({ type: 'hr' });
      continue;
    }

    if (/^#\s+/.test(trimmed) || /^\|/.test(trimmed)) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({ type: 'other' });
      continue;
    }

    const isBulletLine = /^ {0,3}[-*+]\s+(.+)$/.test(line);
    const nestedBulletOrOl = /^ {2,}(?:[-*+]|\d+\.)\s+/.test(line);

    if (inUl) {
      if (nestedBulletOrOl) {
        inNestedSublist = true;
        continue;
      }
      const topLiMatch = line.match(/^ {0,1}[-*+]\s+(.+)$/);
      if (topLiMatch) {
        inNestedSublist = false;
        ulDirectLis.push(topLiMatch[1].trim());
        continue;
      }
      if (/^ {2,}\S/.test(line) && ulDirectLis.length > 0 && !inNestedSublist) {
        ulDirectLis[ulDirectLis.length - 1] = `${ulDirectLis[ulDirectLis.length - 1]} ${trimmed}`;
        continue;
      }
      flushUlBlock();
    }

    if (!inUl && isBulletLine) {
      flushParaBlock();
      const liMatch = line.match(/^ {0,3}[-*+]\s+(.+)$/);
      if (liMatch) {
        inUl = true;
        inNestedSublist = false;
        ulDirectLis = [liMatch[1].trim()];
        continue;
      }
    }

    if (/^ {0,3}\d+\.\s+/.test(line)) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({ type: 'other' });
      continue;
    }

    paraBuf.push(trimmed);
  }

  flushUlBlock();
  flushParaBlock();
  flushQuoteBlock();

  const usedIds = new Set();
  const items = [];
  let currentHeadingDepth = 0;
  let hasHeadingSeen = false;
  let activeLeadInLevel = null;

  const allocUniqueId = (baseId) => {
    let uniqueId = baseId;
    let suffix = 2;
    while (usedIds.has(uniqueId)) {
      uniqueId = `${baseId}-${suffix++}`;
    }
    usedIds.add(uniqueId);
    return uniqueId;
  };

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];

    if (block.type === 'hr') {
      activeLeadInLevel = null;
      continue;
    }

    if (block.type === 'quote') {
      const rawText = cleanInlineMdForTocWorker(block.lines.join(' '));
      if (!rawText) continue;
      const text = clampTocTitleRtrimWorker(rawText, 64);
      if (!text) continue;
      activeLeadInLevel = null;
      const slugged = slugifyTocTitleWorker(rawText.split(/\s+/).slice(0, 7).join(' '));
      const baseId = slugged ? `quote-${slugged}` : `quote-${items.length + 1}`;
      const uniqueId = allocUniqueId(baseId);
      items.push({
        id: uniqueId,
        text,
        tag: 'blockquote',
        level: Math.min(2, currentHeadingDepth),
        isQuote: true,
      });
      continue;
    }

    if (block.type === 'heading') {
      const rawText = cleanInlineMdForTocWorker(block.raw);
      if (!rawText) continue;
      const text = clampTocTitleRtrimWorker(rawText, 72);
      if (!text) continue;
      activeLeadInLevel = null;
      const uniqueId = allocUniqueId(slugifyTocTitleWorker(rawText) || `section-${items.length + 1}`);
      currentHeadingDepth = block.depth;
      hasHeadingSeen = true;
      items.push({
        id: uniqueId,
        text,
        tag: block.tag,
        level: block.depth,
        isQuote: false,
      });
      continue;
    }

    if (block.type === 'para') {
      const subPoints = block.lines.map((ln) => extractEmphasizedSubPointFromMdLineWorker(ln));
      const hasSubPoints = subPoints.some(Boolean);
      const nextBlock = blocks[i + 1];

      if (!hasSubPoints && nextBlock && nextBlock.type === 'ul') {
        const joinedP = cleanInlineMdForTocWorker(block.lines.join(' '));
        if (joinedP && hasLeadInColonForTocWorker(joinedP)) {
          const rtrimmedP = joinedP.replace(/[:\s]+$/u, '').trimEnd() || joinedP;
          const pText = clampTocTitleRtrimWorker(rtrimmedP, 72);
          if (pText) {
            const pLevel = hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0;
            const pSlug = slugifyTocTitleWorker(rtrimmedP.split(/\s+/).slice(0, 8).join(' '));
            const pId = allocUniqueId(pSlug || `section-${items.length + 1}`);
            items.push({ id: pId, text: pText, tag: 'p', level: pLevel, isQuote: false });

            const liLevel = Math.min(4, pLevel + 1);
            for (const rawLi of nextBlock.directLis) {
              const cleanLi = cleanInlineMdForTocWorker(rawLi);
              if (!cleanLi) continue;
              const rtrimmedLi = cleanLi.replace(/[:\s]+$/u, '').trimEnd() || cleanLi;
              const liText = clampTocTitleRtrimWorker(rtrimmedLi, 64);
              if (!liText) continue;
              const liSlug = slugifyTocTitleWorker(rtrimmedLi.split(/\s+/).slice(0, 7).join(' '));
              const liId = allocUniqueId(liSlug || `item-${items.length + 1}`);
              items.push({ id: liId, text: liText, tag: 'li', level: liLevel, isQuote: false });
            }
            activeLeadInLevel = null;
            i += 1;
          }
        }
        continue;
      }

      if (!hasSubPoints && nextBlock && nextBlock.type === 'para') {
        const joinedP = cleanInlineMdForTocWorker(block.lines.join(' '));
        if (
          joinedP &&
          endsWithLeadInColonForTocWorker(joinedP) &&
          nextBlock.lines.length > 0 &&
          extractEmphasizedSubPointFromMdLineWorker(nextBlock.lines[0])
        ) {
          const rtrimmedP = joinedP.replace(/[:\s]+$/u, '').trimEnd() || joinedP;
          const pText = clampTocTitleRtrimWorker(rtrimmedP, 72);
          if (pText) {
            const pLevel = hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0;
            const pSlug = slugifyTocTitleWorker(rtrimmedP.split(/\s+/).slice(0, 8).join(' '));
            const pId = allocUniqueId(pSlug || `section-${items.length + 1}`);
            items.push({ id: pId, text: pText, tag: 'p', level: pLevel, isQuote: false });
            activeLeadInLevel = pLevel;
          }
        }
        continue;
      }

      if (hasSubPoints) {
        for (let lIdx = 0; lIdx < block.lines.length; lIdx += 1) {
          const sub = subPoints[lIdx];
          if (lIdx === 0 && !sub && block.lines.length > 1 && subPoints[1]) {
            const firstLineText = cleanInlineMdForTocWorker(block.lines[0]);
            if (firstLineText && endsWithLeadInColonForTocWorker(firstLineText)) {
              const rtrimmedP = firstLineText.replace(/[:\s]+$/u, '').trimEnd() || firstLineText;
              const pText = clampTocTitleRtrimWorker(rtrimmedP, 72);
              if (pText) {
                const pLevel = hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0;
                const pSlug = slugifyTocTitleWorker(rtrimmedP.split(/\s+/).slice(0, 8).join(' '));
                const pId = allocUniqueId(pSlug || `section-${items.length + 1}`);
                items.push({ id: pId, text: pText, tag: 'p', level: pLevel, isQuote: false });
                activeLeadInLevel = pLevel;
              }
            }
          }

          if (sub) {
            const subLevel =
              activeLeadInLevel !== null
                ? Math.min(4, activeLeadInLevel + 1)
                : hasHeadingSeen
                ? Math.min(4, currentHeadingDepth + 1)
                : 0;
            const subText = clampTocTitleRtrimWorker(sub.seed, 64);
            if (!subText) continue;
            const subSlug = slugifyTocTitleWorker(sub.seed.split(/\s+/).slice(0, 7).join(' '));
            const subId = allocUniqueId(subSlug || `item-${items.length + 1}`);
            items.push({
              id: subId,
              text: subText,
              tag: sub.tag,
              level: subLevel,
              isQuote: false,
            });
          }
        }
      }
    }
  }

  return items;
}

function inferWorkerImageMimeType(urlOrFilename) {
  const clean = String(urlOrFilename || '').split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.webp')) return 'image/webp';
  return '';
}

function extensionForImageMimeType(mimeType) {
  const clean = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpeg' || clean === 'image/jpg') return 'jpg';
  if (clean === 'image/png') return 'png';
  if (clean === 'image/gif') return 'gif';
  if (clean === 'image/svg+xml') return 'svg';
  if (clean === 'image/avif') return 'avif';
  if (clean === 'image/x-icon' || clean === 'image/vnd.microsoft.icon') return 'ico';
  return 'webp';
}

function parseImageDimensionsFromBase64(base64Str) {
  try {
    const cleanB64 = String(base64Str || '').replace(/\s+/g, '');
    if (!cleanB64) return null;
    // Decode whole base64 (max ~550KB) safely to inspect SOF/IHDR/VP8 headers
    const bin = atob(cleanB64);
    const len = bin.length;
    if (len < 12) return null;
    const b = (idx) => bin.charCodeAt(idx);

    // PNG: 89 50 4E 47
    if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 && len >= 24) {
      const width = ((b(16) << 24) | (b(17) << 16) | (b(18) << 8) | b(19)) >>> 0;
      const height = ((b(20) << 24) | (b(21) << 16) | (b(22) << 8) | b(23)) >>> 0;
      return width > 0 && height > 0 ? { width, height } : null;
    }

    // WebP: RIFF .... WEBP
    if (
      b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 &&
      b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50 &&
      len >= 25
    ) {
      const chunk = String.fromCharCode(b(12), b(13), b(14), b(15));
      if (chunk === 'VP8 ' && len >= 30 && b(23) === 0x9d && b(24) === 0x01 && b(25) === 0x2a) {
        const width = (b(26) | (b(27) << 8)) & 0x3fff;
        const height = (b(28) | (b(29) << 8)) & 0x3fff;
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (chunk === 'VP8L' && len >= 25 && b(20) === 0x2f) {
        const width = 1 + (((b(22) & 0x3f) << 8) | b(21));
        const height = 1 + (((b(24) & 0x0f) << 10) | (b(23) << 2) | ((b(22) & 0xc0) >> 6));
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (chunk === 'VP8X' && len >= 30) {
        const width = 1 + (b(24) | (b(25) << 8) | (b(26) << 16));
        const height = 1 + (b(27) | (b(28) << 8) | (b(29) << 16));
        return width > 0 && height > 0 ? { width, height } : null;
      }
    }

    // JPEG: FF D8
    if (b(0) === 0xff && b(1) === 0xd8) {
      let offset = 2;
      while (offset + 4 < len) {
        if (b(offset) !== 0xff) {
          offset += 1;
          continue;
        }
        while (offset < len && b(offset) === 0xff) offset += 1;
        if (offset >= len) break;
        const marker = b(offset++);
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
        if (offset + 1 >= len) break;
        const segLen = (b(offset) << 8) | b(offset + 1);
        if (segLen < 2) break;
        if (
          marker >= 0xc0 &&
          marker <= 0xcf &&
          marker !== 0xc4 &&
          marker !== 0xc8 &&
          marker !== 0xcc &&
          offset + 6 < len
        ) {
          const height = (b(offset + 3) << 8) | b(offset + 4);
          const width = (b(offset + 5) << 8) | b(offset + 6);
          return width > 0 && height > 0 ? { width, height } : null;
        }
        offset += segLen;
      }
    }
  } catch {
    // Abaikan jika gagal membaca header biner gambar
  }
  return null;
}

function appendExtensionToWorkerImageUrl(rawUrl, mimeType) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return clean;
  const [withoutHash, hashPart] = clean.split('#');
  const [pathOnly, queryPart] = withoutHash.split('?');
  if (!/\/api\/images\/[a-zA-Z0-9_-]+$/.test(pathOnly)) {
    return clean;
  }
  const ext = extensionForImageMimeType(mimeType);
  return `${pathOnly}.${ext}${queryPart ? `?${queryPart}` : ''}${hashPart ? `#${hashPart}` : ''}`;
}

function extractFirstPublicImageForSeoWorker(contentMd) {
  const publicMd = stripLockedForSeoWorker(contentMd);
  if (!publicMd) return '';
  const mdImgRegex = /!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  let m;
  while ((m = mdImgRegex.exec(publicMd)) !== null) {
    const candidate = String(m[1] || '').trim();
    if (candidate && !candidate.startsWith('data:')) return candidate;
  }
  const htmlImgRegex = /<img[^>]+src=["']([^"']+)["']/gi;
  while ((m = htmlImgRegex.exec(publicMd)) !== null) {
    const candidate = String(m[1] || '').trim();
    if (candidate && !candidate.startsWith('data:')) return candidate;
  }
  return '';
}

function inferWorkerSquareDim(urlOrFilename, fallbackIfFrontpage = false) {
  const clean = String(urlOrFilename || '').trim();
  if (!clean) return null;
  const m = clean.match(/(?:frontpage-hero|hero-cover)-(\d{3,4})-/);
  if (m?.[1]) {
    const dim = Number(m[1]);
    if (dim === 540 || dim === 720 || dim === 1080) return dim;
  }
  return fallbackIfFrontpage ? 1080 : null;
}

async function resolveWorkerImageMetadata(env, imageUrl, fallbackIfFrontpage = false) {
  const cleanUrl = String(imageUrl || '').trim();
  if (!cleanUrl) {
    return { imageType: '', ogImageWidth: null, ogImageHeight: null, normalizedUrl: '' };
  }
  let imageType = inferWorkerImageMimeType(cleanUrl) || 'image/jpeg';
  let width = inferWorkerSquareDim(cleanUrl, fallbackIfFrontpage);
  let height = width;
  let normalizedUrl = cleanUrl;

  const d1ImgId = extractD1ImageIdFromUrl(cleanUrl);
  if (d1ImgId && env?.DB) {
    try {
      const row = await env.DB.prepare(
        'SELECT filename, mime_type, base64_data FROM images WHERE id = ?1 LIMIT 1'
      )
        .bind(d1ImgId)
        .first();
      if (row) {
        if (row.mime_type) {
          imageType = String(row.mime_type);
          normalizedUrl = appendExtensionToWorkerImageUrl(cleanUrl, imageType);
        }
        const parsedDims = row.base64_data ? parseImageDimensionsFromBase64(row.base64_data) : null;
        if (parsedDims) {
          width = parsedDims.width;
          height = parsedDims.height;
        } else if (row.filename) {
          const dimFromName = inferWorkerSquareDim(String(row.filename), fallbackIfFrontpage);
          if (dimFromName) {
            width = dimFromName;
            height = dimFromName;
          }
        }
      }
    } catch {
      // Abaikan jika tabel images belum ada
    }
  }

  return {
    imageType,
    ogImageWidth: width,
    ogImageHeight: height,
    normalizedUrl,
  };
}

function resolveWorkerAbsoluteImageUrl(rawUrl, siteBaseUrl, workerOrigin) {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/api/images/')) {
    return `${String(workerOrigin || '').replace(/\/+$/, '')}${clean}`;
  }
  const base = String(siteBaseUrl || workerOrigin || '').replace(/\/+$/, '');
  if (!base) return '';
  return clean.startsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
}

function buildArticleSocialCopyWorker(note, site = {}) {
  const siteTitle = String(site.title || 'Mind Log').trim() || 'Mind Log';
  const en = String(site.language || 'id-ID').toLowerCase().startsWith('en');
  const noteTitle = stripOuterQuotesWorker(note.title || '') || siteTitle;
  const summaryClean = stripOuterQuotesWorker(note.summary || '');
  const snippet = markdownToSnippetWorker(note.contentMd || '', 175);
  const rawBody = summaryClean || snippet;

  const tags = (Array.isArray(note.tags) ? note.tags : []).slice(0, 3);
  const tagText =
    tags.length > 0 ? tags.map((t) => `#${String(t).trim().replace(/\s+/g, '')}`).join(' ') : '';
  const readingMin = Math.max(1, Number(note.readingTimeMin || 1));

  const metaDescription = clampSentenceWorker(
    rawBody
      ? rawBody
      : en
      ? `Read "${noteTitle}" (${readingMin} min read) on ${siteTitle}.`
      : `Baca "${noteTitle}" (estimasi ${readingMin} menit baca) di ${siteTitle}.`,
    160
  );

  const rawHook = rawBody
    ? en
      ? `${rawBody} — ${readingMin} min read.${tagText ? ` ${tagText}` : ''}`
      : `${rawBody} — ${readingMin} menit baca.${tagText ? ` ${tagText}` : ''}`
    : en
    ? `Worth reading on ${siteTitle}: "${noteTitle}" (${readingMin} min read).`
    : `Bacaan menarik di ${siteTitle}: "${noteTitle}" (${readingMin} menit baca).`;

  return {
    metaTitle: clampSentenceWorker(`${noteTitle} — ${siteTitle}`, 85),
    ogTitle: noteTitle,
    metaDescription,
    socialHook: clampSentenceWorker(rawHook, 220),
  };
}

function buildFrontpageSocialCopyWorker(site = {}, publishedNotes = []) {
  const siteTitle = String(site.title || 'Mind Log').trim() || 'Mind Log';
  const rawDesc = stripOuterQuotesWorker(site.description || '');
  const heroHeadline = stripOuterQuotesWorker(site.heroTitle || '');
  const en = String(site.language || 'id-ID').toLowerCase().startsWith('en');

  const sorted = [...publishedNotes]
    .filter((n) => n.status === 'published')
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  const titles = sorted
    .slice(0, 3)
    .map((n) => stripOuterQuotesWorker(n.title || ''))
    .filter(Boolean);

  const tagCounts = new Map();
  for (const n of sorted) {
    for (const tag of Array.isArray(n.tags) ? n.tags : []) {
      const cleanTag = String(tag || '').trim();
      if (!cleanTag) continue;
      tagCounts.set(cleanTag, (tagCounts.get(cleanTag) || 0) + 1);
    }
  }
  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => t);

  const count = sorted.length;
  const metaTitle = rawDesc
    ? clampSentenceWorker(`${siteTitle} — ${rawDesc}`, 72)
    : count > 0
    ? `${siteTitle} — ${en ? `${count} Curated Articles & Notes` : `${count} Artikel & Catatan Terpilih`}`
    : siteTitle;

  const ogTitle =
    count > 0 && titles[0]
      ? `${siteTitle} · ${titles[0]}${count > 1 ? ` (+${count - 1} ${en ? 'More' : 'Artikel Lainnya'})` : ''}`
      : heroHeadline && heroHeadline.toLowerCase() !== siteTitle.toLowerCase()
      ? `${siteTitle} — ${heroHeadline}`
      : siteTitle;

  let metaDescription = '';
  if (count === 0) {
    metaDescription =
      rawDesc ||
      (en
        ? `${siteTitle}: curated essays, guides, and practical notes.`
        : `${siteTitle}: kumpulan tulisan, panduan praktis, dan catatan terstruktur.`);
  } else if (count === 1) {
    metaDescription = en
      ? `Featured on ${siteTitle}: "${titles[0]}". ${rawDesc || 'Read the full story now.'}`
      : `Sorotan utama di ${siteTitle}: "${titles[0]}". ${rawDesc || 'Baca ulasan lengkapnya sekarang.'}`;
  } else if (count === 2) {
    metaDescription = en
      ? `Explore "${titles[0]}" & "${titles[1]}" on ${siteTitle}. ${rawDesc}`.trim()
      : `Jelajahi "${titles[0]}" & "${titles[1]}" di ${siteTitle}. ${rawDesc}`.trim();
  } else {
    metaDescription = en
      ? `${count} articles on ${siteTitle}, including "${titles[0]}", "${titles[1]}", and "${titles[2]}".`
      : `${count} artikel di ${siteTitle}, antara lain "${titles[0]}", "${titles[1]}", & "${titles[2]}".`;
  }

  let socialHook = '';
  if (count === 0) {
    socialHook =
      rawDesc ||
      (en
        ? `Discover thoughtful reads and structured notes on ${siteTitle}.`
        : `Temukan catatan terstruktur dan bacaan pilihan di ${siteTitle}.`);
  } else if (count === 1) {
    const snippet = markdownToSnippetWorker(sorted[0].summary || sorted[0].contentMd || '', 95);
    socialHook = en
      ? `Must-read on ${siteTitle}: "${titles[0]}"${snippet ? ` — ${snippet}` : ''}`
      : `Bacaan pilihan di ${siteTitle}: "${titles[0]}"${snippet ? ` — ${snippet}` : ''}`;
  } else {
    const topicSuffix =
      topTags.length > 0
        ? en
          ? ` Topics: ${topTags.join(', ')}.`
          : ` Topik: ${topTags.join(', ')}.`
        : '';
    socialHook = en
      ? `Trending on ${siteTitle}: "${titles[0]}" plus "${titles[1]}" & ${count - 2 > 0 ? `${count - 2} more reads` : 'fresh notes'}.${topicSuffix}`
      : `Rekomendasi bacaan di ${siteTitle}: "${titles[0]}" hingga "${titles[1]}" (${count} artikel aktif).${topicSuffix}`;
  }

  return {
    metaTitle,
    ogTitle,
    metaDescription: clampSentenceWorker(metaDescription, 165),
    socialHook: clampSentenceWorker(socialHook, 220),
  };
}

async function syncD1CachedFrontpageTextMeta(env) {
  await ensureSiteConfigTable(env);
  const cfgRow = await env.DB.prepare(
    'SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1'
  )
    .bind('default')
    .first();
  if (!cfgRow || !cfgRow.config_json) return;

  const parsed = JSON.parse(cfgRow.config_json);
  if (!parsed || typeof parsed !== 'object' || !parsed.site) return;

  const { results: pubRows } = await env.DB.prepare(
    "SELECT * FROM notes WHERE status = 'published' ORDER BY updated_at DESC"
  ).all();
  const publishedNotes = (pubRows || []).map(mapRowToNote);
  const copy = buildFrontpageSocialCopyWorker(parsed.site, publishedNotes);

  const nextSite = {
    ...parsed.site,
    frontpageSeoTitle: copy.metaTitle,
    frontpageOgTitle: copy.ogTitle,
    frontpageSeoDescription: copy.metaDescription,
    frontpageSocialHook: copy.socialHook,
  };
  const nextConfig = { ...parsed, site: nextSite };
  await env.DB.prepare('UPDATE site_config SET config_json = ?1, updated_at = ?2 WHERE id = ?3')
    .bind(JSON.stringify(nextConfig), new Date().toISOString(), 'default')
    .run();
}

function isCommentPostFlood(ipHash) {
  const now = Date.now();
  const entry = isolateCommentFloodGuard.get(ipHash);
  if (!entry || now - entry.windowStart > 60_000) {
    isolateCommentFloodGuard.set(ipHash, { count: 1, windowStart: now });
    if (isolateCommentFloodGuard.size > 2000) {
      const oldestKey = isolateCommentFloodGuard.keys().next().value;
      if (oldestKey) isolateCommentFloodGuard.delete(oldestKey);
    }
    return false;
  }
  entry.count += 1;
  return entry.count > COMMENT_FLOOD_ATTEMPTS_PER_MIN;
}

async function getNormalizedSiteAndCommentsConfig(env) {
  let site = {};
  let adsense = {};
  let rawComments = {};
  try {
    await ensureSiteConfigTable(env);
    const cfgRow = await env.DB.prepare(
      'SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1'
    )
      .bind('default')
      .first();
    if (cfgRow && cfgRow.config_json) {
      const parsed = JSON.parse(cfgRow.config_json);
      if (parsed && typeof parsed === 'object') {
        if (parsed.site && typeof parsed.site === 'object') site = parsed.site;
        if (parsed.adsense && typeof parsed.adsense === 'object') adsense = parsed.adsense;
        if (parsed.comments && typeof parsed.comments === 'object') rawComments = parsed.comments;
      }
    }
  } catch {
    // Gunakan fallback bawaan
  }
  const comments = sanitizeCommentsConfigPayload(rawComments, DEFAULT_COMMENTS_CONFIG);
  return { site, adsense, comments };
}

function extractCommentPublicRow(row) {
  return {
    id: String(row.id || ''),
    articleSlug: String(row.article_slug || ''),
    parentId: row.parent_id ? String(row.parent_id) : null,
    authorName: String(row.author_name || 'Pembaca'),
    authorRole: row.author_role === 'admin' ? 'admin' : 'guest',
    content: String(row.content || ''),
    isPinned: Boolean(row.is_pinned),
    createdAt: String(row.created_at || ''),
  };
}

function extractAdminCommentRow(row) {
  return {
    ...extractCommentPublicRow(row),
    status: row.status === 'approved' || row.status === 'spam' ? row.status : 'pending',
    flagReason: row.flag_reason ? String(row.flag_reason) : null,
  };
}

function normalizeCommentScanText(raw) {
  const base = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = base.toLowerCase();
  const leet = lower
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/!/g, 'i');
  const collapsed = leet.replace(/[^a-z0-9]/g, '');
  return { base, lower, leet, collapsed };
}

const UNSAFE_ADSENSE_TERMS = [
  'judol',
  'judi online',
  'slotgacor',
  'slot online',
  'slot777',
  'slot88',
  'gacor',
  'maxwin',
  'togel',
  'sbobet',
  'pragmaticplay',
  'scatter hitam',
  'kakek zeus',
  'zeus138',
  'rtp live',
  'rtpslot',
  'bo togel',
  'bandar togel',
  'bandar bola',
  'situs slot',
  'link slot',
  'agen slot',
  'depo dana',
  'kasino online',
  'poker online',
  'sabung ayam',
  'bokep',
  'porno',
  'porn',
  'hentai',
  'bugil',
  'ngentot',
  'memek',
  'kontol',
  'colmek',
  'open bo',
  'pijat plus',
  'onlyfans',
  'obat kuat',
  'viagra',
  'cialis',
  'joki pinjol',
  'pinjol ilegal',
  'pesugihan',
  'bangsat',
  'bajingan',
  'goblok',
  'tolol',
  'anjing',
  'fuck',
  'bitch',
  'asshole',
  'whore',
];

const UNSAFE_EXACT_WORDS = ['judi', 'coli', 'vcs', 'milf', 'asu', 'babi'];

const ZERO_VALUE_FILLER_TOKENS = new Set([
  'mantap',
  'mantul',
  'bagus',
  'keren',
  'oke',
  'ok',
  'sip',
  'nice',
  'good',
  'great',
  'thanks',
  'thank',
  'you',
  'thx',
  'tq',
  'makasih',
  'terima',
  'kasih',
  'banyak',
  'info',
  'infonya',
  'artikel',
  'artikelnya',
  'tulisan',
  'tulisannya',
  'sangat',
  'sekali',
  'banget',
  'bermanfaat',
  'membantu',
  'berguna',
  'pertamax',
  'hadir',
  'nyimak',
  'izin',
  'ijin',
  'jejak',
  'gan',
  'bro',
  'sis',
  'min',
  'kak',
  'mas',
  'mbak',
  'om',
  'pak',
  'bu',
  'bos',
  'sharing',
  'share',
  'keep',
  'job',
  'post',
  'postingan',
  'postingannya',
  'recommended',
  'lanjutkan',
  'semangat',
  'sukses',
  'selalu',
  'jos',
  'top',
  'luar',
  'biasa',
  'wkwk',
  'wkwkwk',
  'haha',
  'hahaha',
  'hehe',
  'lol',
]);

const SUBSTANTIVE_REASONING_MARKERS = [
  'karena',
  'sebab',
  'namun',
  'tetapi',
  'tapi',
  'misalnya',
  'contohnya',
  'bagaimana',
  'kenapa',
  'mengapa',
  'apakah',
  'kalau',
  'jika',
  'dibanding',
  'pengalaman',
  'kendala',
  'error',
  'issue',
  'masalah',
  'solusi',
  'menurut',
  'setuju',
  'kurang',
  'lebih',
  'bedanya',
  'berbeda',
  'perlu',
  'sebaiknya',
  'coba',
  'pakai',
  'gunakan',
  'kasus',
  'because',
  'however',
  'although',
  'example',
  'instead',
  'versus',
  'problem',
  'experience',
  'question',
  'wonder',
  'should',
];

const WATCHLIST_SOFT_TERMS = [
  'cek profil',
  'kunjungi',
  'diskon',
  'promo',
  'order',
  'hubungi',
  'followers',
];

function escapeRegexLiteral(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scanFieldSecurityAndSeo(rawAuthorName, rawContent, commentsCfg) {
  const nameScan = normalizeCommentScanText(rawAuthorName);
  const contentScan = normalizeCommentScanText(rawContent);

  if (nameScan.base.length < 2 || nameScan.base.length > 40) {
    return { ok: false, status: 400, error: 'Nama pembaca harus berisi 2 hingga 40 karakter.' };
  }
  if (!/[a-zA-Z\u00C0-\u024F]/.test(nameScan.base)) {
    return { ok: false, status: 400, error: 'Nama pembaca harus mengandung huruf yang wajar.' };
  }

  const combinedRaw = `${nameScan.base}\n${contentScan.base}`;
  if (
    /[<>]|&lt;|&gt;|javascript:|data:text\/html|on(?:error|load|click|mouseover)=|\[url|\[link|\[[^\]]+\]\([^)]+\)/i.test(
      combinedRaw
    )
  ) {
    return {
      ok: false,
      status: 422,
      error: 'Format komentar tidak didukung. Gunakan teks biasa saja.',
    };
  }

  if (commentsCfg.blockAllLinksAndContacts !== false) {
    const obfuscatedLinkPattern =
      /(?:https?:\/\/|ftp:\/\/|www\.|\bt\.me\/|\bwa\.me\/|\bbit\.ly\/|\bs\.id\/|\btinyurl\.com|\blinktr\.ee\/|\b[a-z0-9-]{2,}\s*(?:\.|\[dot\]|\(dot\)|\{dot\}|\s+dot\s+|\s+titik\s+)\s*(?:com|id|co\.id|web\.id|my\.id|net|org|xyz|online|site|shop|top|icu|biz|info|vip|cc|me|co|io|app|dev|gg|ly|click|link|club|fun|win|bet|store|live|pro|tech|cloud)\b)/i;
    if (obfuscatedLinkPattern.test(`${nameScan.lower} ${contentScan.lower}`)) {
      return {
        ok: false,
        status: 422,
        error: 'Tautan atau alamat situs tidak dapat dikirim di kolom komentar.',
      };
    }

    const digitsOnly = combinedRaw.replace(/[\s().\-_/]/g, '');
    if (/(?:\+62|628|08)\d{7,12}/.test(digitsOnly) || /\bwa\s*[:\-]?\s*0?8\d{5,}/i.test(combinedRaw)) {
      return {
        ok: false,
        status: 422,
        error: 'Nomor kontak/WhatsApp atau informasi promosi tidak diizinkan di kolom komentar.',
      };
    }
  }

  // Layer B: AdSense Brand Safety + Kata Terlarang Kustom
  const scanTargets = [
    `${nameScan.lower} ${contentScan.lower}`,
    `${nameScan.leet} ${contentScan.leet}`,
  ];
  const collapsedTarget = `${nameScan.collapsed}${contentScan.collapsed}`;

  for (const term of UNSAFE_ADSENSE_TERMS) {
    const compact = term.replace(/\s+/g, '');
    if (
      scanTargets.some((t) => new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(term)}(?:$|[^a-z0-9])`, 'i').test(t)) ||
      (compact.length >= 5 && collapsedTarget.includes(compact))
    ) {
      return {
        ok: false,
        status: 422,
        error: 'Komentar tidak dapat dikirim.',
      };
    }
  }

  for (const w of UNSAFE_EXACT_WORDS) {
    const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(w)}(?:$|[^a-z0-9])`, 'i');
    if (scanTargets.some((t) => rx.test(t))) {
      return {
        ok: false,
        status: 422,
        error: 'Komentar tidak dapat dikirim.',
      };
    }
  }

  if (commentsCfg.customBlockedWords) {
    const customList = String(commentsCfg.customBlockedWords)
      .split(/[,\n]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 2);
    for (const kw of customList) {
      const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(kw)}(?:$|[^a-z0-9])`, 'i');
      if (scanTargets.some((t) => rx.test(t))) {
        return {
          ok: false,
          status: 422,
          error: 'Komentar mengandung kata yang dibatasi oleh pengelola situs.',
        };
      }
    }
  }

  // Layer C: Panjang & SEO Value Gate
  const contentLen = contentScan.base.length;
  if (contentLen < commentsCfg.minChars) {
    return {
      ok: false,
      status: 400,
      error: 'Komentar masih terlalu singkat. Mohon lengkapi tanggapan Anda.',
    };
  }
  if (contentLen > commentsCfg.maxChars) {
    return {
      ok: false,
      status: 400,
      error: `Komentar terlalu panjang (maksimal ${commentsCfg.maxChars} karakter).`,
    };
  }

  const words = contentScan.base
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, ''))
    .filter(Boolean);

  if (words.length < commentsCfg.minWords) {
    return {
      ok: false,
      status: 400,
      error: 'Mohon tulis kalimat yang lebih jelas agar mudah dipahami.',
    };
  }

  if (commentsCfg.strictSeoValueFilter !== false) {
    if (/(.)\1{4,}/i.test(contentScan.base)) {
      return {
        ok: false,
        status: 422,
        error: 'Hindari pengulangan karakter berlebih agar komentar tetap rapi dan mudah dibaca.',
      };
    }

    const nonWsLen = contentScan.base.replace(/\s+/g, '').length || 1;
    const alphaMatches = contentScan.base.match(/[a-zA-Z]/g) || [];
    if (alphaMatches.length / nonWsLen < 0.58) {
      return {
        ok: false,
        status: 422,
        error: 'Gunakan kalimat teks yang jelas tanpa dominasi simbol atau angka acak.',
      };
    }

    const upperCount = (contentScan.base.match(/[A-Z]/g) || []).length;
    if (alphaMatches.length > 14 && upperCount / alphaMatches.length > 0.55) {
      return {
        ok: false,
        status: 422,
        error: 'Hindari penulisan huruf kapital berlebihan pada komentar.',
      };
    }

    const lowerWords = words.map((w) => w.toLowerCase()).filter(Boolean);
    const uniqueRatio = new Set(lowerWords).size / Math.max(1, lowerWords.length);
    if (lowerWords.length >= 6 && uniqueRatio < 0.45) {
      return {
        ok: false,
        status: 422,
        error: 'Mohon hindari pengulangan kata yang sama secara berlebihan.',
      };
    }

    // Deteksi acak keyboard / gibberish (konsonan beruntun >= 8 tanpa vokal)
    if (/[bcdfghjklmnpqrstvwxyz]{8,}/i.test(contentScan.base)) {
      return {
        ok: false,
        status: 422,
        error: 'Mohon gunakan kalimat yang jelas dan terbaca.',
      };
    }

    // Tolak komentar pujian generik kosong yang tidak menambah nilai SEO on-page
    const hasQuestion = contentScan.base.includes('?');
    const hasReasoning = SUBSTANTIVE_REASONING_MARKERS.some((m) =>
      lowerWords.includes(m)
    );
    const fillerCount = lowerWords.filter((w) => ZERO_VALUE_FILLER_TOKENS.has(w)).length;
    const fillerRatio = fillerCount / Math.max(1, lowerWords.length);
    if (!hasQuestion && !hasReasoning && lowerWords.length < 14 && fillerRatio >= 0.7) {
      return {
        ok: false,
        status: 422,
        error: 'Komentar masih terlalu singkat atau umum. Silakan tulis tanggapan yang lebih jelas.',
      };
    }
  }

  let flagReason = null;
  for (const soft of WATCHLIST_SOFT_TERMS) {
    if (new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(soft)}(?:$|[^a-z0-9])`, 'i').test(contentScan.lower)) {
      flagReason = `watchlist:${soft}`;
      break;
    }
  }

  return {
    ok: true,
    cleanAuthorName: nameScan.base,
    cleanContent: contentScan.base,
    normalizedFingerprint: contentScan.collapsed,
    flagReason,
  };
}

function collectAllowedTurnstileHostnames(request, env, site = {}) {
  const allowed = new Set(['example.com', 'localhost', '127.0.0.1']);
  const addHostFromUrl = (raw) => {
    const val = String(raw || '').trim();
    if (!val || val === '*') return;
    try {
      const u = new URL(val.startsWith('http') ? val : `https://${val}`);
      if (u.hostname) allowed.add(u.hostname.toLowerCase());
    } catch {
      // ignore
    }
  };
  addHostFromUrl(site.baseUrl);
  addHostFromUrl(env.SITE_BASE_URL);
  for (const origin of parseAllowedOrigins(env)) {
    addHostFromUrl(origin);
  }
  addHostFromUrl(request.headers.get('Origin'));
  return allowed;
}

async function verifyCommentTurnstile(token, request, env, rawIp, site = {}) {
  const turnstileSecret = String(env.TURNSTILE_SECRET_KEY || '').trim();
  if (!turnstileSecret) return { ok: true };
  if (!token) {
    return {
      ok: false,
      error: 'Selesaikan verifikasi terlebih dahulu.',
    };
  }
  try {
    const form = new URLSearchParams();
    form.set('secret', turnstileSecret);
    form.set('response', token);
    if (rawIp && rawIp !== 'local-dev') {
      form.set('remoteip', rawIp);
    }
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!data || !data.success) {
      return {
        ok: false,
        error: 'Token verifikasi Turnstile tidak valid atau sudah kedaluwarsa.',
      };
    }
    if (data.hostname) {
      const allowedHosts = collectAllowedTurnstileHostnames(request, env, site);
      const tokenHost = String(data.hostname).trim().toLowerCase();
      if (
        allowedHosts.size > 3 &&
        !allowedHosts.has(tokenHost) &&
        !tokenHost.endsWith('.pages.dev') &&
        !tokenHost.endsWith('.workers.dev')
      ) {
        return {
          ok: false,
          error: 'Hostname verifikasi Turnstile tidak cocok dengan domain situs.',
        };
      }
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Gagal menghubungi layanan verifikasi Turnstile.',
    };
  }
}

async function fetchPublicThreadComments(env, slug, limit = 15, cursorCreatedAt = '', cursorId = '') {
  await ensureCommentsTable(env);

  const countRow = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM comments WHERE article_slug = ?1 AND status = 'approved'"
  )
    .bind(slug)
    .first();
  const totalCount = Number(countRow?.total || 0);

  let rootStmt;
  if (cursorCreatedAt && cursorId) {
    rootStmt = env.DB.prepare(
      `SELECT id, article_slug, parent_id, author_name, author_role, content, is_pinned, created_at
       FROM comments
       WHERE article_slug = ?1 AND status = 'approved' AND parent_id IS NULL
         AND (created_at < ?2 OR (created_at = ?2 AND id < ?3))
       ORDER BY is_pinned DESC, created_at DESC, id DESC
       LIMIT ?4`
    ).bind(slug, cursorCreatedAt, cursorId, limit + 1);
  } else {
    rootStmt = env.DB.prepare(
      `SELECT id, article_slug, parent_id, author_name, author_role, content, is_pinned, created_at
       FROM comments
       WHERE article_slug = ?1 AND status = 'approved' AND parent_id IS NULL
       ORDER BY is_pinned DESC, created_at DESC, id DESC
       LIMIT ?2`
    ).bind(slug, limit + 1);
  }

  const { results: rawRoots } = await rootStmt.all();
  const rootRows = rawRoots || [];
  const hasMore = rootRows.length > limit;
  const pageRoots = rootRows.slice(0, limit).map(extractCommentPublicRow);

  let replies = [];
  if (pageRoots.length > 0) {
    const rootIds = pageRoots.map((c) => c.id);
    const placeholders = rootIds.map((_, idx) => `?${idx + 2}`).join(', ');
    const { results: rawReplies } = await env.DB.prepare(
      `SELECT id, article_slug, parent_id, author_name, author_role, content, is_pinned, created_at
       FROM comments
       WHERE article_slug = ?1 AND status = 'approved' AND parent_id IN (${placeholders})
       ORDER BY created_at ASC, id ASC`
    )
      .bind(slug, ...rootIds)
      .all();
    replies = (rawReplies || []).map(extractCommentPublicRow);
  }

  const lastRoot = pageRoots[pageRoots.length - 1];
  const nextCursor =
    hasMore && lastRoot ? { createdAt: lastRoot.createdAt, id: lastRoot.id } : null;

  return {
    comments: [...pageRoots, ...replies],
    totalCount,
    hasMore,
    nextCursor,
  };
}

async function purgeArticleCommentCaches(request, env, slug, site = {}) {
  try {
    if (typeof caches === 'undefined' || !caches.default) return;
    const reqUrl = new URL(request.url);
    const workerOrigin = reqUrl.origin;
    const encodedSlug = encodeURIComponent(slug);
    const targets = [
      `${workerOrigin}/api/comments?slug=${encodedSlug}&limit=15`,
      `${workerOrigin}/api/comments?slug=${encodedSlug}`,
    ];
    const baseOrigins = new Set([workerOrigin]);
    const configuredBase = String(site.baseUrl || env.SITE_BASE_URL || '')
      .trim()
      .replace(/\/+$/, '');
    if (configuredBase) baseOrigins.add(configuredBase);
    for (const orig of baseOrigins) {
      targets.push(
        `${workerOrigin}/api/seo-meta?path=${encodeURIComponent(`/note/${slug}`)}&origin=${encodeURIComponent(orig)}`
      );
    }
    await Promise.allSettled(targets.map((t) => caches.default.delete(new Request(t))));
  } catch {
    // Abaikan error cache API
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      if (!isOriginAllowed(request, env)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    const isPublicImageRead =
      path.startsWith('/api/images/') && (request.method === 'GET' || request.method === 'HEAD');
    if (path.startsWith('/api/') && !isPublicImageRead && !isOriginAllowed(request, env)) {
      return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403, request, env);
    }

    // 1. Health Check, Versi Script Worker & Auto-Bootstrap Tabel Shopee D1
    if (path === '/api/health' && request.method === 'GET') {
      const shopeeBootstrap = await ensureShopeeProductsTable(env)
        .then((res) => res)
        .catch(() => ({ ok: false, table: 'shopee_products', indexes: [] }));
      return jsonResponse(
        {
          ok: true,
          mode: 'cloudflare-d1',
          version: WORKER_SCRIPT_VERSION,
          shopeeTableReady: Boolean(shopeeBootstrap?.ok),
          shopeeIndexes: shopeeBootstrap?.indexes || [],
          endpoints: ['notes', 'images', 'config', 'seo-meta', 'comments', 'stats', 'sitemap', 'shopee'],
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 2. Verifikasi Secret Editor Room (Dilindungi Rate Limit Multi-Scope & Lockout D1 Atomik)
    if (path === '/api/auth/verify' && request.method === 'POST') {
      const rlCtx = await getRateLimitContext(request, env);
      const lockedSeconds = await checkAuthLockout(rlCtx, env);
      if (lockedSeconds > 0) {
        return jsonResponse(
          {
            ok: false,
            error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${lockedSeconds} detik.`,
          },
          429,
          request,
          env,
          { 'Retry-After': String(lockedSeconds), 'Cache-Control': 'no-store' }
        );
      }

      const ok = await isAuthorized(request, env);
      if (!ok) {
        await recordAuthFailure(rlCtx, env);
        return jsonResponse(
          { ok: false, error: 'Token atau password Editor Room salah.' },
          401,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }

      await clearAuthFailures(rlCtx, env);
      return jsonResponse({ ok: true }, 200, request, env, { 'Cache-Control': 'no-store' });
    }

    // 3. List Catatan
    if (path === '/api/notes' && request.method === 'GET') {
      const wantDrafts = url.searchParams.get('includeDrafts') === '1';
      let authorized = false;
      if (wantDrafts && request.headers.get('Authorization')) {
        const rlCtx = await getRateLimitContext(request, env);
        const lockedSeconds = await checkAuthLockout(rlCtx, env);
        if (lockedSeconds > 0) {
          return jsonResponse(
            { error: `Akses dibatasi sementara (${lockedSeconds} detik).` },
            429,
            request,
            env,
            { 'Retry-After': String(lockedSeconds), 'Cache-Control': 'no-store' }
          );
        }
        authorized = await isAuthorized(request, env);
        if (!authorized) {
          await recordAuthFailure(rlCtx, env);
        } else {
          await clearAuthFailures(rlCtx, env);
        }
      }

      const stmt = authorized
        ? env.DB.prepare('SELECT * FROM notes ORDER BY updated_at DESC')
        : env.DB.prepare("SELECT * FROM notes WHERE status = 'published' ORDER BY updated_at DESC");

      const { results } = await stmt.all();
      const extraHeaders = authorized
        ? { 'Cache-Control': 'no-store' }
        : { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=300' };
      return jsonResponse({ notes: (results || []).map(mapRowToNote) }, 200, request, env, extraHeaders);
    }

    // 4. Detail Catatan berdasarkan Slug
    if (path.startsWith('/api/notes/') && request.method === 'GET') {
      const slug = decodeURIComponent(path.replace('/api/notes/', '')).trim().toLowerCase();
      if (!isValidSlug(slug)) {
        return jsonResponse({ error: 'Slug tidak valid.' }, 400, request, env);
      }

      const row = await env.DB.prepare('SELECT * FROM notes WHERE slug = ?1 LIMIT 1')
        .bind(slug)
        .first();

      if (!row) {
        return jsonResponse({ error: 'Catatan tidak ditemukan.' }, 404, request, env);
      }

      if (row.status === 'draft') {
        const authHeader = request.headers.get('Authorization');
        if (!authHeader) {
          return jsonResponse({ error: 'Catatan tidak ditemukan.' }, 404, request, env, {
            'Cache-Control': 'no-store',
          });
        }
        const rlCtx = await getRateLimitContext(request, env);
        const lockedSeconds = await checkAuthLockout(rlCtx, env);
        if (lockedSeconds > 0) {
          return jsonResponse(
            { error: `Akses dibatasi sementara (${lockedSeconds} detik).` },
            429,
            request,
            env,
            { 'Retry-After': String(lockedSeconds), 'Cache-Control': 'no-store' }
          );
        }
        const authorized = await isAuthorized(request, env);
        if (!authorized) {
          await recordAuthFailure(rlCtx, env);
          return jsonResponse({ error: 'Catatan tidak ditemukan.' }, 404, request, env, {
            'Cache-Control': 'no-store',
          });
        }
        await clearAuthFailures(rlCtx, env);
      } else {
        const ipHash = await getHashedClientIp(request, env);
        if (!isPublicWriteFlood(ipHash)) {
          await logPageView(request, env, slug);
        }
      }

      return jsonResponse({ note: mapRowToNote(row) }, 200, request, env);
    }

    // 5. Simpan / Update Catatan (Editor Room Only)
    if (path === '/api/notes' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_NOTE_PAYLOAD_BYTES);
      } catch (err) {
        if (err && err.message === 'PAYLOAD_TOO_LARGE') {
          return jsonResponse({ error: 'Payload catatan terlalu besar.' }, 413, request, env);
        }
        return jsonResponse({ error: 'Format JSON tidak valid.' }, 400, request, env);
      }

      const slug = String(body.slug || '').trim().toLowerCase();
      const title = String(body.title || '').trim();
      const contentMd = String(body.contentMd || '');

      if (!slug || !isValidSlug(slug) || !title || !contentMd) {
        return jsonResponse({ error: 'Slug valid, judul, dan konten wajib diisi.' }, 400, request, env);
      }

      const now = new Date().toISOString();
      const status = body.status === 'draft' ? 'draft' : 'published';
      const tagsJson = JSON.stringify(Array.isArray(body.tags) ? body.tags : []);
      const lockedCount = Number(body.lockedCount || 0);
      const hasLocked = lockedCount > 0 ? 1 : 0;
      const coverDisplayMode =
        body.coverDisplayMode === 'card-og-only' ? 'card-og-only' : 'poster';
      const cleanVisibility = normalizeArticleVisibilityWorker(body.visibility);
      const visibilityJson = JSON.stringify(cleanVisibility || {});

      await ensureNotesCoverDisplayColumn(env);
      await ensureNotesVisibilityColumn(env);

      const prevRow = await env.DB.prepare(
        'SELECT cover_image FROM notes WHERE slug = ?1 LIMIT 1'
      )
        .bind(slug)
        .first();
      const prevCoverImage = prevRow?.cover_image ? String(prevRow.cover_image).trim() : '';
      const nextCoverImage = body.coverImage ? String(body.coverImage).trim() : '';

      await env.DB.prepare(
        `INSERT INTO notes (
           id, slug, title, summary, content_md, tags_json, status,
           has_locked_blocks, locked_count, cover_image, cover_display_mode, visibility_json, author, reading_time_min,
           created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
         ON CONFLICT(slug) DO UPDATE SET
           title = excluded.title,
           summary = excluded.summary,
           content_md = excluded.content_md,
           tags_json = excluded.tags_json,
           status = excluded.status,
           has_locked_blocks = excluded.has_locked_blocks,
           locked_count = excluded.locked_count,
           cover_image = excluded.cover_image,
           cover_display_mode = excluded.cover_display_mode,
           visibility_json = excluded.visibility_json,
           author = excluded.author,
           reading_time_min = excluded.reading_time_min,
           updated_at = excluded.updated_at`
      )
        .bind(
          String(body.id || slug),
          slug,
          title,
          String(body.summary || ''),
          contentMd,
          tagsJson,
          status,
          hasLocked,
          lockedCount,
          nextCoverImage || null,
          coverDisplayMode,
          visibilityJson,
          String(body.author || 'Developer Owner'),
          Number(body.readingTimeMin || 1),
          String(body.createdAt || now),
          now
        )
        .run();

      if (prevCoverImage && prevCoverImage !== nextCoverImage) {
        const prevId = extractD1ImageIdFromUrl(prevCoverImage);
        if (prevId && !contentMd.includes(`/api/images/${prevId}`)) {
          await cleanupUnusedD1Image(env, prevCoverImage, slug).catch(() => {});
        }
      }

      await syncD1CachedFrontpageTextMeta(env).catch(() => {});
      await purgeArticleCommentCaches(request, env, slug, {}).catch(() => {});
      await purgeShopeeMatchCacheForSlug(request, env, slug).catch(() => {});
      try {
        await ensureShopeeProductsTable(env);
        const cntRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM shopee_products').first();
        if (Number(cntRow?.cnt || 0) > 0) {
          await rebuildShopeeHotPool(env);
        }
      } catch {
        // Jangan gagalkan penyimpanan artikel jika tabel shopee belum siap
      }

      const saved = await env.DB.prepare('SELECT * FROM notes WHERE slug = ?1 LIMIT 1')
        .bind(slug)
        .first();
      return jsonResponse({ note: mapRowToNote(saved) }, 200, request, env);
    }

    // 6. Hapus Catatan (Editor Room Only)
    if (path.startsWith('/api/notes/') && request.method === 'DELETE') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }
      const slug = decodeURIComponent(path.replace('/api/notes/', '')).trim().toLowerCase();
      if (!isValidSlug(slug)) {
        return jsonResponse({ error: 'Slug tidak valid.' }, 400, request, env);
      }
      const existingNote = await env.DB.prepare(
        'SELECT cover_image FROM notes WHERE slug = ?1 LIMIT 1'
      )
        .bind(slug)
        .first();
      await env.DB.prepare('DELETE FROM notes WHERE slug = ?1').bind(slug).run();
      await ensureCommentsTable(env).catch(() => {});
      await env.DB.prepare('DELETE FROM comments WHERE article_slug = ?1')
        .bind(slug)
        .run()
        .catch(() => {});
      if (existingNote?.cover_image) {
        await cleanupUnusedD1Image(env, existingNote.cover_image, slug).catch(() => {});
      }
      await syncD1CachedFrontpageTextMeta(env).catch(() => {});
      await purgeArticleCommentCaches(request, env, slug, {}).catch(() => {});
      await purgeShopeeMatchCacheForSlug(request, env, slug).catch(() => {});
      try {
        await ensureShopeeProductsTable(env);
        const cntRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM shopee_products').first();
        if (Number(cntRow?.cnt || 0) > 0) {
          await rebuildShopeeHotPool(env);
        }
      } catch {
        // ignore
      }
      return jsonResponse({ ok: true }, 200, request, env);
    }

    // 7. Upload Gambar WebP Base64 ke D1 (Editor Room Only)
    if (path === '/api/images' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_NOTE_PAYLOAD_BYTES);
      } catch (err) {
        if (err && err.message === 'PAYLOAD_TOO_LARGE') {
          return jsonResponse({ error: 'Ukuran payload gambar melebihi batas.' }, 413, request, env);
        }
        return jsonResponse({ error: 'Format JSON tidak valid.' }, 400, request, env);
      }

      const base64Data = String(body.base64Data || '').trim();
      const sizeBytes = Number(body.sizeBytes || 0);
      const mimeType = String(body.mimeType || 'image/webp');
      const filename = String(body.filename || `img-${Date.now()}.webp`);

      if (!base64Data) {
        return jsonResponse({ error: 'Data gambar kosong.' }, 400, request, env);
      }
      if (sizeBytes > MAX_IMAGE_BYTES) {
        return jsonResponse(
          { error: `Ukuran gambar melewati batas aman D1 (${Math.round(MAX_IMAGE_BYTES / 1024)} KB).` },
          413,
          request,
          env
        );
      }

      const id = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await env.DB.prepare(
        `INSERT INTO images (id, filename, mime_type, base64_data, size_bytes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
      )
        .bind(id, filename, mimeType, base64Data, sizeBytes, new Date().toISOString())
        .run();

      const ext = extensionForImageMimeType(mimeType);
      return jsonResponse({ id, url: `/api/images/${id}.${ext}` }, 200, request, env);
    }

    // 8. Sajikan Gambar dari D1 (GET & HEAD agar kompatibel penuh dengan WhatsApp/Social crawler)
    if (path.startsWith('/api/images/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const rawId = decodeURIComponent(path.replace('/api/images/', '')).trim();
      if (!/^[a-zA-Z0-9._-]+$/.test(rawId)) {
        return new Response('Invalid image id', { status: 400 });
      }
      const id = rawId.replace(/\.(?:webp|jpe?g|png|gif|avif|svg|ico)$/i, '');
      const row = await env.DB.prepare(
        'SELECT mime_type, base64_data FROM images WHERE id = ?1 LIMIT 1'
      )
        .bind(id)
        .first();

      if (!row) {
        return new Response('Image not found', { status: 404 });
      }

      const bin = atob(row.base64_data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }

      const headers = {
        'Content-Type': row.mime_type || 'image/jpeg',
        'Content-Length': String(bytes.byteLength),
        'Accept-Ranges': 'bytes',
        'Content-Disposition': 'inline',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'X-Content-Type-Options': 'nosniff',
      };

      if (request.method === 'HEAD') {
        return new Response(null, { status: 200, headers });
      }

      return new Response(bytes, {
        status: 200,
        headers,
      });
    }

    // 8b. Hapus Gambar Lama dari D1 (Editor Room Only)
    if (path.startsWith('/api/images/') && request.method === 'DELETE') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }
      const rawId = decodeURIComponent(path.replace('/api/images/', '')).trim();
      if (!/^[a-zA-Z0-9._-]+$/.test(rawId)) {
        return jsonResponse({ error: 'Invalid image id' }, 400, request, env);
      }
      const id = rawId.replace(/\.(?:webp|jpe?g|png|gif|avif|svg|ico)$/i, '');
      const excludeSlug = String(url.searchParams.get('excludeSlug') || '').trim().toLowerCase();
      const deleted = await cleanupUnusedD1Image(env, `/api/images/${id}`, excludeSlug);
      return jsonResponse({ ok: true, deleted }, 200, request, env);
    }

    // 9. Beacon Tracking View / Bot (Dilindungi Anti-Flood D1)
    if (path === '/api/track' && request.method === 'POST') {
      const ipHash = await getHashedClientIp(request, env);
      if (isPublicWriteFlood(ipHash)) {
        return jsonResponse({ ok: true, throttled: true }, 200, request, env);
      }

      const body = await readJsonWithLimit(request, MAX_SMALL_PAYLOAD_BYTES).catch(() => ({}));
      const slug = String(body.slug || '').trim().toLowerCase();
      if (slug && isValidSlug(slug)) {
        await logPageView(request, env, slug, String(body.referer || ''));
      }
      return jsonResponse({ ok: true }, 200, request, env);
    }

    // 10. Statistik Pengunjung & Crawler + Gudang Arsip 30 Hari (Editor Room Only)
    if (path === '/api/stats' && request.method === 'GET') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      await ensurePageViewsArchiveTable(env);
      const { cutoffIso } = getStatsArchiveCutoff(STATS_RETENTION_DAYS);
      const hasPendingArchive = await env.DB.prepare(
        'SELECT 1 AS hasOld FROM page_views WHERE viewed_at < ?1 LIMIT 1'
      )
        .bind(cutoffIso)
        .first();
      if (hasPendingArchive) {
        await archiveOldPageViews(env, STATS_RETENTION_DAYS, { maxBatches: 5 }).catch(() => {});
      }

      const now = new Date();
      const utcYear = now.getUTCFullYear();
      const utcMonth = now.getUTCMonth();
      const utcDay = now.getUTCDate();
      const parseBoundaryIso = (paramName, fallbackDate) => {
        const raw = url.searchParams.get(paramName);
        if (raw) {
          const parsedMs = Date.parse(raw);
          if (Number.isFinite(parsedMs)) {
            return new Date(parsedMs).toISOString();
          }
        }
        return fallbackDate.toISOString();
      };

      const todayStartIso = parseBoundaryIso(
        'todayStart',
        new Date(Date.UTC(utcYear, utcMonth, utcDay, 0, 0, 0, 0))
      );
      const last7StartIso = parseBoundaryIso(
        'last7Start',
        new Date(Date.UTC(utcYear, utcMonth, utcDay - 6, 0, 0, 0, 0))
      );
      const last15StartIso = parseBoundaryIso(
        'last15Start',
        new Date(Date.UTC(utcYear, utcMonth, utcDay - 14, 0, 0, 0, 0))
      );
      const monthStartIso = parseBoundaryIso(
        'monthStart',
        new Date(Date.UTC(utcYear, utcMonth, 1, 0, 0, 0, 0))
      );

      const totals = await env.DB.prepare(
        `SELECT
           COUNT(*) AS totalViews,
           SUM(CASE WHEN viewer_type = 'human' THEN 1 ELSE 0 END) AS humanViews,
           SUM(CASE WHEN viewer_type = 'bot' THEN 1 ELSE 0 END) AS botViews,
           SUM(CASE WHEN viewed_at >= ?1 THEN 1 ELSE 0 END) AS todayTotalViews,
           SUM(CASE WHEN viewed_at >= ?1 AND viewer_type = 'human' THEN 1 ELSE 0 END) AS todayHumanViews,
           SUM(CASE WHEN viewed_at >= ?1 AND viewer_type = 'bot' THEN 1 ELSE 0 END) AS todayBotViews,
           SUM(CASE WHEN viewed_at >= ?2 THEN 1 ELSE 0 END) AS last7TotalViews,
           SUM(CASE WHEN viewed_at >= ?2 AND viewer_type = 'human' THEN 1 ELSE 0 END) AS last7HumanViews,
           SUM(CASE WHEN viewed_at >= ?2 AND viewer_type = 'bot' THEN 1 ELSE 0 END) AS last7BotViews,
           SUM(CASE WHEN viewed_at >= ?3 THEN 1 ELSE 0 END) AS last15TotalViews,
           SUM(CASE WHEN viewed_at >= ?3 AND viewer_type = 'human' THEN 1 ELSE 0 END) AS last15HumanViews,
           SUM(CASE WHEN viewed_at >= ?3 AND viewer_type = 'bot' THEN 1 ELSE 0 END) AS last15BotViews,
           SUM(CASE WHEN viewed_at >= ?4 THEN 1 ELSE 0 END) AS monthTotalViews,
           SUM(CASE WHEN viewed_at >= ?4 AND viewer_type = 'human' THEN 1 ELSE 0 END) AS monthHumanViews,
           SUM(CASE WHEN viewed_at >= ?4 AND viewer_type = 'bot' THEN 1 ELSE 0 END) AS monthBotViews
         FROM page_views`
      )
        .bind(todayStartIso, last7StartIso, last15StartIso, monthStartIso)
        .first();

      const archiveMonthDay = monthStartIso.slice(0, 10);
      const archiveTotals = await env.DB.prepare(
        `SELECT
           COALESCE(SUM(hit_count), 0) AS totalViews,
           COALESCE(SUM(CASE WHEN viewer_type = 'human' THEN hit_count ELSE 0 END), 0) AS humanViews,
           COALESCE(SUM(CASE WHEN viewer_type = 'bot' THEN hit_count ELSE 0 END), 0) AS botViews,
           COALESCE(SUM(CASE WHEN day_date >= ?1 THEN hit_count ELSE 0 END), 0) AS monthTotalViews,
           COALESCE(SUM(CASE WHEN day_date >= ?1 AND viewer_type = 'human' THEN hit_count ELSE 0 END), 0) AS monthHumanViews,
           COALESCE(SUM(CASE WHEN day_date >= ?1 AND viewer_type = 'bot' THEN hit_count ELSE 0 END), 0) AS monthBotViews
         FROM page_views_daily_archive`
      )
        .bind(archiveMonthDay)
        .first();

      const parseOptionalIso = (paramName) => {
        const raw = url.searchParams.get(paramName);
        if (!raw) return null;
        const parsedMs = Date.parse(raw);
        return Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : null;
      };
      const parseOptionalYmd = (paramName) => {
        const raw = String(url.searchParams.get(paramName) || '').trim();
        return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
      };
      const detailStartIso = parseOptionalIso('detailStart');
      const detailEndIso = parseOptionalIso('detailEnd');
      const archiveStartDay =
        parseOptionalYmd('archiveStartDay') || (detailStartIso ? detailStartIso.slice(0, 10) : null);
      const archiveEndDay =
        parseOptionalYmd('archiveEndDay') || (detailEndIso ? detailEndIso.slice(0, 10) : null);

      const liveDetailTotals = await env.DB.prepare(
        `SELECT
           COUNT(*) AS totalViews,
           SUM(CASE WHEN viewer_type = 'human' THEN 1 ELSE 0 END) AS humanViews,
           SUM(CASE WHEN viewer_type = 'bot' THEN 1 ELSE 0 END) AS botViews
         FROM page_views
         WHERE (?1 IS NULL OR viewed_at >= ?1)
           AND (?2 IS NULL OR viewed_at < ?2)`
      )
        .bind(detailStartIso, detailEndIso)
        .first();

      const archiveDetailTotals = await env.DB.prepare(
        `SELECT
           COALESCE(SUM(hit_count), 0) AS totalViews,
           COALESCE(SUM(CASE WHEN viewer_type = 'human' THEN hit_count ELSE 0 END), 0) AS humanViews,
           COALESCE(SUM(CASE WHEN viewer_type = 'bot' THEN hit_count ELSE 0 END), 0) AS botViews
         FROM page_views_daily_archive
         WHERE (?1 IS NULL OR day_date >= ?1)
           AND (?2 IS NULL OR day_date < ?2)`
      )
        .bind(archiveStartDay, archiveEndDay)
        .first();

      const crawlersRes = await env.DB.prepare(
        `SELECT bot_name AS botName, user_agent AS userAgent, COUNT(*) AS count, MAX(viewed_at) AS lastSeen
         FROM page_views
         WHERE viewer_type = 'bot'
           AND (?1 IS NULL OR viewed_at >= ?1)
           AND (?2 IS NULL OR viewed_at < ?2)
         GROUP BY bot_name, user_agent
         ORDER BY count DESC`
      )
        .bind(detailStartIso, detailEndIso)
        .all();

      const archiveCrawlersRes = await env.DB.prepare(
        `SELECT bot_name AS botName, sample_user_agent AS userAgent,
                SUM(hit_count) AS count, MAX(last_seen_at) AS lastSeen
         FROM page_views_daily_archive
         WHERE viewer_type = 'bot'
           AND (?1 IS NULL OR day_date >= ?1)
           AND (?2 IS NULL OR day_date < ?2)
         GROUP BY bot_name, sample_user_agent`
      )
        .bind(archiveStartDay, archiveEndDay)
        .all();

      const mergedCrawlersMap = new Map();
      const mergeCrawlerRows = (rows) => {
        for (const row of rows || []) {
          const rawBotName = String(row?.botName || '').trim();
          const rawUa = String(row?.userAgent || '').trim();
          const shouldReclassify =
            Boolean(rawUa) &&
            (!rawBotName ||
              rawBotName === 'CrawlerLainnya' ||
              rawBotName === 'OtherCrawler' ||
              rawBotName === 'SocialPreviewBot');
          const resolvedBotName =
            (shouldReclassify ? detectBot(rawUa).botName : null) || rawBotName || 'CrawlerLainnya';

          const prev = mergedCrawlersMap.get(resolvedBotName);
          const rowCount = Number(row?.count || 0);
          const rowLastSeen = String(row?.lastSeen || '');
          const nextLastSeen =
            prev?.lastSeen && prev.lastSeen > rowLastSeen ? prev.lastSeen : rowLastSeen;
          const nextSampleUa =
            prev?.lastSeen && prev.lastSeen > rowLastSeen
              ? prev.sampleUserAgent || rawUa
              : rawUa || prev?.sampleUserAgent || '';
          mergedCrawlersMap.set(resolvedBotName, {
            botName: resolvedBotName,
            count: (prev?.count || 0) + rowCount,
            lastSeen: nextLastSeen,
            ...(nextSampleUa ? { sampleUserAgent: nextSampleUa } : {}),
          });
        }
      };
      mergeCrawlerRows(crawlersRes.results);
      mergeCrawlerRows(archiveCrawlersRes.results);

      const normalizedCrawlers = Array.from(mergedCrawlersMap.values()).sort(
        (a, b) => b.count - a.count
      );

      const liveTopNotesRes = await env.DB.prepare(
        `SELECT
           v.slug AS slug,
           COALESCE(n.title, v.slug) AS title,
           COUNT(*) AS views,
           SUM(CASE WHEN v.viewer_type = 'human' THEN 1 ELSE 0 END) AS humanViews,
           SUM(CASE WHEN v.viewer_type = 'bot' THEN 1 ELSE 0 END) AS botViews
         FROM page_views v
         LEFT JOIN notes n ON n.slug = v.slug
         WHERE (?1 IS NULL OR v.viewed_at >= ?1)
           AND (?2 IS NULL OR v.viewed_at < ?2)
         GROUP BY v.slug`
      )
        .bind(detailStartIso, detailEndIso)
        .all();

      const archiveTopNotesRes = await env.DB.prepare(
        `SELECT
           a.slug AS slug,
           COALESCE(n.title, a.slug) AS title,
           SUM(a.hit_count) AS views,
           SUM(CASE WHEN a.viewer_type = 'human' THEN a.hit_count ELSE 0 END) AS humanViews,
           SUM(CASE WHEN a.viewer_type = 'bot' THEN a.hit_count ELSE 0 END) AS botViews
         FROM page_views_daily_archive a
         LEFT JOIN notes n ON n.slug = a.slug
         WHERE (?1 IS NULL OR a.day_date >= ?1)
           AND (?2 IS NULL OR a.day_date < ?2)
         GROUP BY a.slug`
      )
        .bind(archiveStartDay, archiveEndDay)
        .all();

      const mergedNotesMap = new Map();
      for (const row of [...(liveTopNotesRes.results || []), ...(archiveTopNotesRes.results || [])]) {
        const slug = String(row?.slug || '');
        if (!slug) continue;
        const prev = mergedNotesMap.get(slug);
        if (!prev) {
          mergedNotesMap.set(slug, {
            slug,
            title: String(row?.title || slug),
            views: Number(row?.views || 0),
            humanViews: Number(row?.humanViews || 0),
            botViews: Number(row?.botViews || 0),
          });
        } else {
          prev.views += Number(row?.views || 0);
          prev.humanViews += Number(row?.humanViews || 0);
          prev.botViews += Number(row?.botViews || 0);
          if (prev.title === prev.slug && row?.title) {
            prev.title = String(row.title);
          }
        }
      }
      const mergedTopNotes = Array.from(mergedNotesMap.values())
        .sort((a, b) => b.views - a.views)
        .slice(0, 10);

      const recentRes = await env.DB.prepare(
        `SELECT slug, viewer_type AS viewerType, bot_name AS botName, user_agent AS userAgent, viewed_at AS viewedAt
         FROM page_views
         ORDER BY viewed_at DESC
         LIMIT 20`
      ).all();

      const normalizedRecentLogs = (recentRes.results || []).map((item) => {
        let botName = item.botName || null;
        if (
          item.viewerType === 'bot' &&
          item.userAgent &&
          (!botName ||
            botName === 'CrawlerLainnya' ||
            botName === 'OtherCrawler' ||
            botName === 'SocialPreviewBot')
        ) {
          botName = detectBot(item.userAgent).botName || botName;
        }
        return {
          slug: item.slug,
          viewerType: item.viewerType,
          botName,
          viewedAt: item.viewedAt,
        };
      });

      const archiveSummary = await getStatsArchiveSummary(env, STATS_RETENTION_DAYS);

      const totalViews = Number(totals?.totalViews || 0) + Number(archiveTotals?.totalViews || 0);
      const humanViews = Number(totals?.humanViews || 0) + Number(archiveTotals?.humanViews || 0);
      const botViews = Number(totals?.botViews || 0) + Number(archiveTotals?.botViews || 0);

      const monthTotalViews =
        Number(totals?.monthTotalViews || 0) + Number(archiveTotals?.monthTotalViews || 0);
      const monthHumanViews =
        Number(totals?.monthHumanViews || 0) + Number(archiveTotals?.monthHumanViews || 0);
      const monthBotViews =
        Number(totals?.monthBotViews || 0) + Number(archiveTotals?.monthBotViews || 0);

      return jsonResponse(
        {
          source: 'd1-live',
          totalViews,
          humanViews,
          botViews,
          periods: {
            total: { totalViews, humanViews, botViews },
            today: {
              totalViews: Number(totals?.todayTotalViews || 0),
              humanViews: Number(totals?.todayHumanViews || 0),
              botViews: Number(totals?.todayBotViews || 0),
            },
            last7Days: {
              totalViews: Number(totals?.last7TotalViews || 0),
              humanViews: Number(totals?.last7HumanViews || 0),
              botViews: Number(totals?.last7BotViews || 0),
            },
            last15Days: {
              totalViews: Number(totals?.last15TotalViews || 0),
              humanViews: Number(totals?.last15HumanViews || 0),
              botViews: Number(totals?.last15BotViews || 0),
            },
            thisMonth: {
              totalViews: monthTotalViews,
              humanViews: monthHumanViews,
              botViews: monthBotViews,
            },
          },
          detailSummary: {
            totalViews:
              Number(liveDetailTotals?.totalViews || 0) +
              Number(archiveDetailTotals?.totalViews || 0),
            humanViews:
              Number(liveDetailTotals?.humanViews || 0) +
              Number(archiveDetailTotals?.humanViews || 0),
            botViews:
              Number(liveDetailTotals?.botViews || 0) +
              Number(archiveDetailTotals?.botViews || 0),
          },
          archiveSummary,
          crawlers: normalizedCrawlers,
          topNotes: mergedTopNotes,
          recentLogs: normalizedRecentLogs,
        },
        200,
        request,
        env
      );
    }

    // 10b. Gudang Arsip Statistik (>30 Hari): Baca Ringkasan Bulanan & Rincian Harian
    if (path === '/api/stats/archive' && request.method === 'GET') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      await ensurePageViewsArchiveTable(env);

      const monthFilter = String(url.searchParams.get('month') || '').trim();
      const validMonth = /^\d{4}-\d{2}$/.test(monthFilter) ? monthFilter : '';
      const viewerTypeFilter = String(url.searchParams.get('viewerType') || 'all').trim().toLowerCase();
      const searchFilter = String(url.searchParams.get('search') || '').trim().toLowerCase();
      const rawLimit = Number(url.searchParams.get('limit') || 50);
      const isExport = url.searchParams.get('export') === '1';
      const maxLimit = isExport ? 5000 : 200;
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(maxLimit, Math.round(rawLimit)))
        : 50;
      const rawOffset = Number(url.searchParams.get('offset') || 0);
      const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.round(rawOffset)) : 0;

      const summary = await getStatsArchiveSummary(env, STATS_RETENTION_DAYS);

      const monthlyRes = await env.DB.prepare(
        `SELECT
           substr(day_date, 1, 7) AS month,
           COALESCE(SUM(hit_count), 0) AS totalViews,
           COALESCE(SUM(CASE WHEN viewer_type = 'human' THEN hit_count ELSE 0 END), 0) AS humanViews,
           COALESCE(SUM(CASE WHEN viewer_type = 'bot' THEN hit_count ELSE 0 END), 0) AS botViews,
           COUNT(DISTINCT slug) AS uniqueArticles,
           COUNT(DISTINCT CASE WHEN viewer_type = 'bot' AND bot_name != '' THEN bot_name END) AS uniqueBots,
           COUNT(*) AS rowsCount
         FROM page_views_daily_archive
         GROUP BY substr(day_date, 1, 7)
         ORDER BY month DESC`
      ).all();

      const whereClauses = [];
      const binds = [];

      if (validMonth) {
        binds.push(`${validMonth}%`);
        whereClauses.push(`a.day_date LIKE ?${binds.length}`);
      }
      if (viewerTypeFilter === 'human' || viewerTypeFilter === 'bot') {
        binds.push(viewerTypeFilter);
        whereClauses.push(`a.viewer_type = ?${binds.length}`);
      }
      if (searchFilter) {
        const pattern = `%${searchFilter}%`;
        binds.push(pattern, pattern, pattern, pattern);
        const i1 = binds.length - 3;
        const i2 = binds.length - 2;
        const i3 = binds.length - 1;
        const i4 = binds.length;
        whereClauses.push(
          `(LOWER(a.slug) LIKE ?${i1} OR LOWER(COALESCE(n.title, '')) LIKE ?${i2} OR LOWER(a.bot_name) LIKE ?${i3} OR LOWER(a.sample_user_agent) LIKE ?${i4})`
        );
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
      const countRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt
         FROM page_views_daily_archive a
         LEFT JOIN notes n ON n.slug = a.slug
         ${whereSql}`
      )
        .bind(...binds)
        .first();

      const entryBinds = [...binds, limit, offset];
      const limitIdx = binds.length + 1;
      const offsetIdx = binds.length + 2;

      const entriesRes = await env.DB.prepare(
        `SELECT
           a.day_date AS dayDate,
           a.slug AS slug,
           COALESCE(n.title, a.slug) AS title,
           a.viewer_type AS viewerType,
           a.bot_name AS botName,
           a.sample_user_agent AS sampleUserAgent,
           a.hit_count AS hitCount,
           a.last_seen_at AS lastSeenAt
         FROM page_views_daily_archive a
         LEFT JOIN notes n ON n.slug = a.slug
         ${whereSql}
         ORDER BY a.day_date DESC, a.hit_count DESC, a.slug ASC
         LIMIT ?${limitIdx} OFFSET ?${offsetIdx}`
      )
        .bind(...entryBinds)
        .all();

      return jsonResponse(
        {
          source: 'd1-live',
          summary,
          monthly: (monthlyRes.results || []).map((m) => ({
            month: String(m.month || ''),
            totalViews: Number(m.totalViews || 0),
            humanViews: Number(m.humanViews || 0),
            botViews: Number(m.botViews || 0),
            uniqueArticles: Number(m.uniqueArticles || 0),
            uniqueBots: Number(m.uniqueBots || 0),
            rowsCount: Number(m.rowsCount || 0),
          })),
          entries: (entriesRes.results || []).map((e) => ({
            dayDate: String(e.dayDate || ''),
            slug: String(e.slug || ''),
            title: String(e.title || e.slug || ''),
            viewerType: e.viewerType === 'bot' ? 'bot' : 'human',
            botName: String(e.botName || ''),
            sampleUserAgent: String(e.sampleUserAgent || ''),
            hitCount: Number(e.hitCount || 0),
            lastSeenAt: String(e.lastSeenAt || ''),
          })),
          totalMatchingEntries: Number(countRow?.cnt || 0),
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 10c. Jalankan Penggudangan Manual (>30 Hari) Sekarang (Editor Room Only)
    if (path === '/api/stats/archive' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      const result = await archiveOldPageViews(env, STATS_RETENTION_DAYS, { maxBatches: 25 });
      const summary = await getStatsArchiveSummary(env, STATS_RETENTION_DAYS);

      return jsonResponse(
        {
          ...result,
          summary,
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 11. Dinamis sitemap.xml & robots.txt dari D1
    if (path === '/sitemap.xml' && request.method === 'GET') {
      const base = (env.SITE_BASE_URL || url.origin).replace(/\/+$/, '');
      const { results } = await env.DB.prepare(
        "SELECT slug, updated_at FROM notes WHERE status = 'published' ORDER BY updated_at DESC"
      ).all();

      const today = new Date().toISOString().split('T')[0];
      const staticViews = ['about', 'privacy', 'terms', 'disclaimer', 'contact'];
      const entries = [
        `  <url><loc>${base}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
        ...staticViews.map(
          (v) =>
            `  <url><loc>${base}/${v}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${v === 'about' || v === 'contact' ? '0.6' : '0.5'}</priority></url>`
        ),
        ...(results || []).map((r) => {
          const lastmod = String(r.updated_at || today).split('T')[0];
          const loc = `${base}/note/${encodeURIComponent(r.slug)}`;
          return `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`;
        }),
      ];

      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
      return new Response(xml, {
        status: 200,
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    if (path === '/robots.txt' && request.method === 'GET') {
      const base = (env.SITE_BASE_URL || url.origin).replace(/\/+$/, '');
      const txt = `User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: ${base}/sitemap.xml\n`;
      return new Response(txt, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    // 12. Konfigurasi Situs Publik (GET publik, POST Editor Room Only)
    if (path === '/api/config' && request.method === 'GET') {
      try {
        await ensureSiteConfigTable(env);
        await ensureShopeeProductsTable(env);

        const { results: cfgRows } = await env.DB.prepare(
          "SELECT id, config_json, updated_at FROM site_config WHERE id IN ('default', 'shopee_hot_pool')"
        ).all();

        let defaultRow = null;
        let hotPoolRow = null;
        for (const r of cfgRows || []) {
          if (r.id === 'default') defaultRow = r;
          if (r.id === 'shopee_hot_pool') hotPoolRow = r;
        }

        if (!defaultRow) {
          return jsonResponse({ config: null, updatedAt: null }, 200, request, env, {
            'Cache-Control': 'no-store',
          });
        }

        let parsed = null;
        try {
          parsed = JSON.parse(defaultRow.config_json);
        } catch {
          parsed = null;
        }

        if (parsed && typeof parsed === 'object') {
          let hotPool = null;
          if (hotPoolRow && hotPoolRow.config_json) {
            try {
              hotPool = JSON.parse(hotPoolRow.config_json);
            } catch {
              hotPool = null;
            }
          }

          if (!hotPool) {
            await migrateLegacyShopeeItemsIfEmpty(env, parsed?.site?.shopeeRotator).catch(() => {});
            hotPool = await rebuildShopeeHotPool(env).catch(() => null);
          } else if (Number(hotPool.totalCount || 0) > 0) {
            const builtMs = hotPool.builtAt ? Date.parse(hotPool.builtAt) : 0;
            if (!Number.isFinite(builtMs) || Date.now() - builtMs > SHOPEE_HOT_POOL_TTL_MS) {
              hotPool = await rebuildShopeeHotPool(env).catch(() => hotPool);
            }
          }

          if (hotPool && parsed.site) {
            const baseRotator =
              parsed.site.shopeeRotator && typeof parsed.site.shopeeRotator === 'object'
                ? parsed.site.shopeeRotator
                : {};
            const hasD1Catalog = Number(hotPool.totalCount || 0) > 0;
            const resolvedItems = hasD1Catalog
              ? Array.isArray(hotPool.items)
                ? hotPool.items
                : []
              : Array.isArray(baseRotator.items)
              ? baseRotator.items
              : [];
            parsed.site.shopeeRotator = {
              ...baseRotator,
              items: resolvedItems,
              catalogTotal: Number(hotPool.totalCount || resolvedItems.length || 0),
              hotPoolLimit: SHOPEE_HOT_POOL_LIMIT,
              hotPoolUpdatedAt: hotPool.builtAt || null,
              hotPoolPopularCount: Number(hotPool.popularNotesCount || 0),
              hotPoolRecentCount: Number(hotPool.recentNotesCount || 0),
            };
          }
        }

        return jsonResponse(
          { config: parsed, updatedAt: defaultRow.updated_at || null },
          200,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      } catch {
        return jsonResponse({ config: null, updatedAt: null }, 200, request, env, {
          'Cache-Control': 'no-store',
        });
      }
    }

    if (path === '/api/config' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_CONFIG_PAYLOAD_BYTES);
      } catch (err) {
        if (err && err.message === 'PAYLOAD_TOO_LARGE') {
          return jsonResponse({ error: 'Payload konfigurasi terlalu besar.' }, 413, request, env);
        }
        return jsonResponse({ error: 'Format JSON tidak valid.' }, 400, request, env);
      }

      await ensureSiteConfigTable(env);
      await ensureShopeeProductsTable(env);

      const existingRow = await env.DB.prepare(
        'SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1'
      )
        .bind('default')
        .first();
      let existingObj = {};
      if (existingRow && existingRow.config_json) {
        try {
          existingObj = JSON.parse(existingRow.config_json) || {};
        } catch {
          existingObj = {};
        }
      }

      const cleanConfig = sanitizeSiteConfigPayload(body, existingObj);
      const incomingShopeeRotator = cleanConfig?.site?.shopeeRotator;

      // Auto-migrasi sekali saja bila tabel shopee_products masih kosong namun payload lama membawa items
      await migrateLegacyShopeeItemsIfEmpty(
        env,
        incomingShopeeRotator?.items?.length ? incomingShopeeRotator : existingObj?.site?.shopeeRotator
      ).catch(() => {});

      const hotPool = await getHotPoolSnapshotSafe(env, { refreshIfStale: false }).catch(() => null);

      // Simpan pengaturan global Shopee di site_config TANPA membebani config_json dengan daftar produk
      const configToStore = {
        ...cleanConfig,
        site: {
          ...(cleanConfig.site || {}),
          ...(cleanConfig.site?.shopeeRotator
            ? {
                shopeeRotator: {
                  ...cleanConfig.site.shopeeRotator,
                  items: [],
                },
              }
            : {}),
        },
      };

      const now = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO site_config (id, config_json, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(id) DO UPDATE SET
           config_json = excluded.config_json,
           updated_at = excluded.updated_at`
      )
        .bind('default', JSON.stringify(configToStore), now)
        .run();

      const prevFrontpageImg = String(existingObj?.site?.frontpageOgImage || '').trim();
      const nextFrontpageImg = String(cleanConfig?.site?.frontpageOgImage || '').trim();
      if (prevFrontpageImg && prevFrontpageImg !== nextFrontpageImg) {
        await cleanupUnusedD1Image(env, prevFrontpageImg).catch(() => {});
      }

      const responseConfig = {
        ...configToStore,
        site: {
          ...configToStore.site,
          ...(configToStore.site?.shopeeRotator && hotPool
            ? {
                shopeeRotator: {
                  ...configToStore.site.shopeeRotator,
                  items: Array.isArray(hotPool.items) ? hotPool.items : [],
                  catalogTotal: Number(hotPool.totalCount || 0),
                  hotPoolLimit: SHOPEE_HOT_POOL_LIMIT,
                  hotPoolUpdatedAt: hotPool.builtAt || now,
                  hotPoolPopularCount: Number(hotPool.popularNotesCount || 0),
                  hotPoolRecentCount: Number(hotPool.recentNotesCount || 0),
                },
              }
            : {}),
        },
      };

      return jsonResponse({ ok: true, config: responseConfig, updatedAt: now }, 200, request, env, {
        'Cache-Control': 'no-store',
      });
    }

    // 12a. Katalog Shopee Affiliate Skala Besar (D1 Terpisah + Hot Pool 70)
    if (path === '/api/shopee/products' && request.method === 'GET') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) return authCheck.response;

      await ensureShopeeProductsTable(env);

      // Pastikan item legacy ter-migrasi jika tabel shopee_products masih kosong
      const cntInit = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM shopee_products').first();
      if (Number(cntInit?.cnt || 0) === 0) {
        const defRow = await env.DB.prepare(
          'SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1'
        )
          .bind('default')
          .first()
          .catch(() => null);
        if (defRow?.config_json) {
          try {
            const parsedDef = JSON.parse(defRow.config_json);
            await migrateLegacyShopeeItemsIfEmpty(env, parsedDef?.site?.shopeeRotator);
          } catch {
            // ignore
          }
        }
      }

      const exportMode = url.searchParams.get('export') === 'all';
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      const rawPage = Number(url.searchParams.get('page') || 1);
      const rawLimit = Number(url.searchParams.get('limit') || 25);
      const page = Number.isFinite(rawPage) ? Math.max(1, Math.round(rawPage)) : 1;
      const limit = exportMode
        ? MAX_D1_SHOPEE_CATALOG
        : Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(250, Math.round(rawLimit)))
        : 25;
      const offset = exportMode ? 0 : (page - 1) * limit;

      const summaryRow = await env.DB.prepare(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END), 0) AS activeCount,
           COALESCE(SUM(CASE WHEN enabled = 1 AND is_fallback_global = 1 THEN 1 ELSE 0 END), 0) AS fallbackCount
         FROM shopee_products`
      ).first();

      let filteredTotal = Number(summaryRow?.total || 0);
      let rows = [];
      if (q && !exportMode) {
        const likePattern = `%${q}%`;
        const fCntRow = await env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM shopee_products
           WHERE LOWER(title) LIKE ?1 OR LOWER(description) LIKE ?1 OR LOWER(product_url) LIKE ?1 OR LOWER(target_tags_json) LIKE ?1 OR LOWER(id) LIKE ?1`
        )
          .bind(likePattern)
          .first();
        filteredTotal = Number(fCntRow?.cnt || 0);
        const { results } = await env.DB.prepare(
          `SELECT * FROM shopee_products
           WHERE LOWER(title) LIKE ?1 OR LOWER(description) LIKE ?1 OR LOWER(product_url) LIKE ?1 OR LOWER(target_tags_json) LIKE ?1 OR LOWER(id) LIKE ?1
           ORDER BY sort_order ASC, created_at ASC
           LIMIT ?2 OFFSET ?3`
        )
          .bind(likePattern, limit, offset)
          .all();
        rows = results || [];
      } else {
        const { results } = await env.DB.prepare(
          `SELECT * FROM shopee_products
           ORDER BY sort_order ASC, created_at ASC
           LIMIT ?1 OFFSET ?2`
        )
          .bind(limit, offset)
          .all();
        rows = results || [];
      }

      const hotPool = await getHotPoolSnapshotSafe(env, { refreshIfStale: false }).catch(() => null);
      const items = rows.map((r, idx) => mapShopeeProductRowToItem(r, offset + idx + 1));

      return jsonResponse(
        {
          items,
          total: Number(summaryRow?.total || 0),
          filteredTotal,
          activeCount: Number(summaryRow?.activeCount || 0),
          fallbackCount: Number(summaryRow?.fallbackCount || 0),
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(filteredTotal / Math.max(1, limit))),
          hotPoolItems: Array.isArray(hotPool?.items) ? hotPool.items : [],
          hotPoolStats: hotPool
            ? {
                count: Array.isArray(hotPool.items) ? hotPool.items.length : 0,
                limit: SHOPEE_HOT_POOL_LIMIT,
                popularNotesCount: Number(hotPool.popularNotesCount || 0),
                recentNotesCount: Number(hotPool.recentNotesCount || 0),
                builtAt: hotPool.builtAt || null,
              }
            : null,
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path === '/api/shopee/products' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) return authCheck.response;

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_SHOPEE_BULK_PAYLOAD_BYTES);
      } catch (err) {
        if (err && err.message === 'PAYLOAD_TOO_LARGE') {
          return jsonResponse({ error: 'Payload produk Shopee melebihi 1 MB.' }, 413, request, env);
        }
        return jsonResponse({ error: 'Format JSON tidak valid.' }, 400, request, env);
      }

      await ensureShopeeProductsTable(env);

      const mode =
        body.mode === 'replace' ? 'replace' : body.mode === 'upsert' ? 'upsert' : 'append';
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const sanitizeOpts = {
        stripTrackingQueryParams: body.stripTrackingQueryParams !== false,
        autoMarkEmptyTagAsFallbackGlobal: body.autoMarkEmptyTagAsFallbackGlobal !== false,
      };

      const nowIso = new Date().toISOString();
      let startOrder = 1;
      if (mode === 'replace') {
        await env.DB.prepare('DELETE FROM shopee_products').run();
      } else {
        const maxRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt, COALESCE(MAX(sort_order), 0) AS maxOrder FROM shopee_products'
        ).first();
        const existingCount = Number(maxRow?.cnt || 0);
        if (mode === 'append' && existingCount >= MAX_D1_SHOPEE_CATALOG) {
          return jsonResponse(
            {
              error: `Batas kapasitas katalog D1 tercapai (${MAX_D1_SHOPEE_CATALOG} produk).`,
            },
            400,
            request,
            env
          );
        }
        startOrder = Number(maxRow?.maxOrder || 0) + 1;
      }

      const maxAllowedInsert =
        mode === 'replace' ? MAX_D1_SHOPEE_CATALOG : MAX_D1_SHOPEE_CATALOG;
      const toWrite = [];
      for (let i = 0; i < Math.min(rawItems.length, maxAllowedInsert); i++) {
        const clean = sanitizeShopeeProductItemWorker(rawItems[i], i, sanitizeOpts);
        if (!clean) continue;
        toWrite.push({
          ...clean,
          sortOrder:
            mode === 'upsert' && Number(rawItems[i]?.catalogIndex) >= 1
              ? Math.round(Number(rawItems[i].catalogIndex))
              : startOrder + toWrite.length,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (toWrite.length > 0) {
        await batchInsertShopeeProducts(env, toWrite);
      }

      const hotPool = await rebuildShopeeHotPool(env);
      return jsonResponse(
        {
          ok: true,
          savedCount: toWrite.length,
          total: hotPool.totalCount,
          activeCount: hotPool.activeCount,
          hotPoolItems: hotPool.items,
          hotPoolStats: {
            count: hotPool.items.length,
            limit: SHOPEE_HOT_POOL_LIMIT,
            popularNotesCount: hotPool.popularNotesCount,
            recentNotesCount: hotPool.recentNotesCount,
            builtAt: hotPool.builtAt,
          },
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path.startsWith('/api/shopee/products/') && request.method === 'PATCH') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) return authCheck.response;

      const targetId = decodeURIComponent(path.replace('/api/shopee/products/', ''))
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '');
      if (!targetId) {
        return jsonResponse({ error: 'ID produk tidak valid.' }, 400, request, env);
      }

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_SMALL_PAYLOAD_BYTES * 2);
      } catch {
        return jsonResponse({ error: 'Payload JSON tidak valid.' }, 400, request, env);
      }

      await ensureShopeeProductsTable(env);
      const existingRow = await env.DB.prepare(
        'SELECT * FROM shopee_products WHERE id = ?1 LIMIT 1'
      )
        .bind(targetId)
        .first();
      if (!existingRow) {
        return jsonResponse({ error: 'Produk tidak ditemukan di D1.' }, 404, request, env);
      }

      const currentItem = mapShopeeProductRowToItem(existingRow, existingRow.sort_order);
      const merged = {
        ...currentItem,
        ...(body.item && typeof body.item === 'object' ? body.item : body),
        id: targetId,
      };
      const clean = sanitizeShopeeProductItemWorker(merged, 0, {
        stripTrackingQueryParams: body.stripTrackingQueryParams !== false,
        autoMarkEmptyTagAsFallbackGlobal: false,
      });
      if (!clean) {
        return jsonResponse(
          { error: 'URL Shopee atau judul produk tidak valid setelah pembaruan.' },
          400,
          request,
          env
        );
      }

      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `UPDATE shopee_products
         SET enabled = ?1,
             product_url = ?2,
             title = ?3,
             description = ?4,
             image_url = ?5,
             target_tags_json = ?6,
             cta_label = ?7,
             badge = ?8,
             is_fallback_global = ?9,
             updated_at = ?10
         WHERE id = ?11`
      )
        .bind(
          clean.enabled ? 1 : 0,
          clean.productUrl,
          clean.title,
          clean.description,
          clean.imageUrl,
          JSON.stringify(clean.targetTags || []),
          clean.ctaLabel,
          clean.badge || '',
          clean.isFallbackGlobal ? 1 : 0,
          nowIso,
          targetId
        )
        .run();

      const hotPool =
        body.skipRebuild === true ? null : await rebuildShopeeHotPool(env).catch(() => null);

      return jsonResponse(
        {
          ok: true,
          item: { ...clean, catalogIndex: currentItem.catalogIndex },
          ...(hotPool
            ? {
                hotPoolItems: hotPool.items,
                hotPoolStats: {
                  count: hotPool.items.length,
                  limit: SHOPEE_HOT_POOL_LIMIT,
                  popularNotesCount: hotPool.popularNotesCount,
                  recentNotesCount: hotPool.recentNotesCount,
                  builtAt: hotPool.builtAt,
                },
              }
            : {}),
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (
      (path === '/api/shopee/products' || path.startsWith('/api/shopee/products/')) &&
      request.method === 'DELETE'
    ) {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) return authCheck.response;

      await ensureShopeeProductsTable(env);

      if (path === '/api/shopee/products') {
        if (url.searchParams.get('all') !== '1') {
          return jsonResponse({ error: 'Konfirmasi ?all=1 diperlukan.' }, 400, request, env);
        }
        await env.DB.prepare('DELETE FROM shopee_products').run();
      } else {
        const targetId = decodeURIComponent(path.replace('/api/shopee/products/', ''))
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '');
        if (!targetId) {
          return jsonResponse({ error: 'ID produk tidak valid.' }, 400, request, env);
        }
        await env.DB.prepare('DELETE FROM shopee_products WHERE id = ?1').bind(targetId).run();
      }

      const hotPool = await rebuildShopeeHotPool(env);
      return jsonResponse(
        {
          ok: true,
          total: hotPool.totalCount,
          activeCount: hotPool.activeCount,
          hotPoolItems: hotPool.items,
          hotPoolStats: {
            count: hotPool.items.length,
            limit: SHOPEE_HOT_POOL_LIMIT,
            popularNotesCount: hotPool.popularNotesCount,
            recentNotesCount: hotPool.recentNotesCount,
            builtAt: hotPool.builtAt,
          },
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path === '/api/shopee/bootstrap' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) return authCheck.response;

      let body = {};
      try {
        body = await readJsonWithLimit(request, MAX_SMALL_PAYLOAD_BYTES);
      } catch {
        body = {};
      }

      const bootstrapRes = await ensureShopeeProductsTable(env, { force: true });
      const verified = await verifyShopeeTableBootstrap(env).catch(() => ({
        tableExists: true,
        indexes: bootstrapRes.indexes,
        objects: [],
      }));

      let migratedLegacy = false;
      try {
        await ensureSiteConfigTable(env);
        const defRow = await env.DB.prepare('SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1')
          .bind('default')
          .first();
        if (defRow?.config_json) {
          const parsedDef = JSON.parse(defRow.config_json);
          migratedLegacy = await migrateLegacyShopeeItemsIfEmpty(env, parsedDef?.site?.shopeeRotator);
        }
      } catch {
        migratedLegacy = false;
      }

      const hotPool =
        body.rebuildHotPool === true
          ? await rebuildShopeeHotPool(env)
          : await getHotPoolSnapshotSafe(env, { refreshIfStale: false });

      return jsonResponse(
        {
          ok: Boolean(bootstrapRes.ok && verified.tableExists),
          table: 'shopee_products',
          indexes: verified.indexes.length ? verified.indexes : bootstrapRes.indexes,
          migratedLegacy,
          total: Number(hotPool?.totalCount || 0),
          activeCount: Number(hotPool?.activeCount || 0),
          hotPoolItems: Array.isArray(hotPool?.items) ? hotPool.items : [],
          hotPoolStats: hotPool
            ? {
                count: Array.isArray(hotPool.items) ? hotPool.items.length : 0,
                limit: SHOPEE_HOT_POOL_LIMIT,
                popularNotesCount: Number(hotPool.popularNotesCount || 0),
                recentNotesCount: Number(hotPool.recentNotesCount || 0),
                builtAt: hotPool.builtAt || null,
              }
            : null,
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path === '/api/shopee/rebuild-hot-pool' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) return authCheck.response;

      const hotPool = await rebuildShopeeHotPool(env);
      return jsonResponse(
        {
          ok: true,
          total: hotPool.totalCount,
          activeCount: hotPool.activeCount,
          hotPoolItems: hotPool.items,
          hotPoolStats: {
            count: hotPool.items.length,
            limit: SHOPEE_HOT_POOL_LIMIT,
            popularNotesCount: hotPool.popularNotesCount,
            recentNotesCount: hotPool.recentNotesCount,
            builtAt: hotPool.builtAt,
          },
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path === '/api/shopee/match' && request.method === 'GET') {
      const slug = String(url.searchParams.get('slug') || '')
        .trim()
        .toLowerCase();
      if (slug && !isValidSlug(slug)) {
        return jsonResponse({ error: 'Slug artikel tidak valid.' }, 400, request, env);
      }
      const rawRefs = String(url.searchParams.get('refs') || '');
      const refs = rawRefs
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean)
        .slice(0, 12);

      const cacheUrl = `${url.origin}/api/shopee/match?slug=${encodeURIComponent(slug)}${
        refs.length > 0 ? `&refs=${encodeURIComponent(refs.join(','))}` : ''
      }`;
      if (typeof caches !== 'undefined' && caches.default) {
        try {
          const cached = await caches.default.match(new Request(cacheUrl));
          if (cached) {
            const headers = new Headers(cached.headers);
            for (const [k, v] of Object.entries(corsHeaders(request, env))) {
              headers.set(k, v);
            }
            return new Response(cached.body, { status: cached.status, headers });
          }
        } catch {
          // Lanjut ambil langsung dari D1
        }
      }

      const result = await resolveShopeeMatchForNoteWorker(env, slug, refs).catch(() => ({
        items: [],
        catalogTotal: 0,
      }));
      const resp = jsonResponse(result, 200, request, env, {
        'Cache-Control': 'public, max-age=1800, stale-while-revalidate=3600',
      });
      if (typeof caches !== 'undefined' && caches.default) {
        try {
          await caches.default.put(new Request(cacheUrl), resp.clone());
        } catch {
          // Abaikan kegagalan cache write
        }
      }
      return resp;
    }

    // 12b. Metadata OG / WhatsApp / SEO Dinamis untuk Edge Function (GET publik)
    if (path === '/api/seo-meta' && request.method === 'GET') {
      const reqPath = String(url.searchParams.get('path') || '/').trim() || '/';
      const tagFilter = String(url.searchParams.get('tag') || '').trim();
      const queryFilter = String(url.searchParams.get('q') || '').trim();
      const originParam = String(url.searchParams.get('origin') || '').trim().replace(/\/+$/, '');

      let site = {};
      try {
        await ensureSiteConfigTable(env);
        const cfgRow = await env.DB.prepare(
          'SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1'
        )
          .bind('default')
          .first();
        if (cfgRow && cfgRow.config_json) {
          const parsed = JSON.parse(cfgRow.config_json);
          if (parsed && parsed.site) site = parsed.site;
        }
      } catch {
        site = {};
      }

      const baseUrl = (originParam || site.baseUrl || env.SITE_BASE_URL || url.origin).replace(
        /\/+$/,
        ''
      );
      const workerOrigin = url.origin;
      const isEn = String(site.language || 'id-ID').toLowerCase().startsWith('en');
      const shortLang = isEn ? 'en' : 'id';
      const locale = isEn ? 'en_US' : 'id_ID';
      const siteName = String(site.title || 'Mind Log').trim() || 'Mind Log';
      const siteAuthor = String(site.author || siteName).trim() || siteName;

      const { results: pubRows } = await env.DB.prepare(
        "SELECT * FROM notes WHERE status = 'published' ORDER BY updated_at DESC"
      ).all();
      const publishedNotes = (pubRows || []).map(mapRowToNote);

      const frontpageCopy = buildFrontpageSocialCopyWorker(site, publishedNotes);
      const hasGeneratedFrontpageImg = Boolean(String(site.frontpageOgImage || '').trim());
      const rawFrontpageImageUrl =
        resolveWorkerAbsoluteImageUrl(site.frontpageOgImage, baseUrl, workerOrigin) ||
        resolveWorkerAbsoluteImageUrl(site.heroBgImageUrl, baseUrl, workerOrigin);
      const frontpageImgMeta = await resolveWorkerImageMetadata(
        env,
        rawFrontpageImageUrl,
        hasGeneratedFrontpageImg
      );
      const frontpageImageUrl = frontpageImgMeta.normalizedUrl || rawFrontpageImageUrl;
      const latestUpdatedIso = publishedNotes[0]?.updatedAt || new Date().toISOString();

      const cleanPath = reqPath.replace(/\/+$/, '') || '/';
      const tagPathMatch = cleanPath.match(/^\/tag\/([^/?#]+)$/);
      const resolvedTagFilter = (
        tagPathMatch?.[1] ? decodeURIComponent(tagPathMatch[1]) : tagFilter
      )
        .replace(/^#+/, '')
        .trim();
      const isAdmin = cleanPath === '/admin';
      const rawSnippets = site.customSnippets;
      const customSnippetsForPage =
        rawSnippets &&
        rawSnippets.enabled &&
        !(rawSnippets.publicOnly !== false && isAdmin)
          ? {
              enabled: true,
              publicOnly: rawSnippets.publicOnly !== false,
              headHtml: String(rawSnippets.headHtml || ''),
              bodyHtml: String(rawSnippets.bodyHtml || ''),
            }
          : null;
      const noteMatch = cleanPath.match(/^\/note\/([^/?#]+)$/);

      if (noteMatch?.[1]) {
        const slug = decodeURIComponent(noteMatch[1]).trim().toLowerCase();
        const note = publishedNotes.find((n) => n.slug === slug);
        if (!note) {
          return jsonResponse(
            {
              found: false,
              kind: 'not-found',
              title: isEn ? `Note Not Found — ${siteName}` : `Catatan Tidak Ditemukan — ${siteName}`,
              ogTitle: isEn ? `Note Not Found — ${siteName}` : `Catatan Tidak Ditemukan — ${siteName}`,
              description: stripOuterQuotesWorker(site.description) || frontpageCopy.metaDescription,
              ogDescription: frontpageCopy.socialHook,
              ogImage: frontpageImageUrl,
              imageType: frontpageImgMeta.imageType,
              ogImageWidth: frontpageImgMeta.ogImageWidth,
              ogImageHeight: frontpageImgMeta.ogImageHeight,
              imageAlt: siteName,
              ogType: 'website',
              canonicalUrl: `${baseUrl}/note/${encodeURIComponent(slug)}`,
              robots: 'noindex, nofollow',
              siteName,
              author: siteAuthor,
              updatedTime: latestUpdatedIso,
              locale,
              shortLang,
            },
            200,
            request,
            env,
            { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
          );
        }

        const articleCopy = buildArticleSocialCopyWorker(note, site);
        const rawInlineImage = extractFirstPublicImageForSeoWorker(note.contentMd);
        const rawArticleImage =
          resolveWorkerAbsoluteImageUrl(note.coverImage, baseUrl, workerOrigin) ||
          resolveWorkerAbsoluteImageUrl(rawInlineImage, baseUrl, workerOrigin) ||
          frontpageImageUrl;
        const usesFrontpageFallback =
          !note.coverImage && !rawInlineImage && hasGeneratedFrontpageImg;
        const articleImgMeta = await resolveWorkerImageMetadata(
          env,
          rawArticleImage,
          usesFrontpageFallback
        );
        const articleImage = articleImgMeta.normalizedUrl || rawArticleImage;

        let commentsCfg = { ...DEFAULT_COMMENTS_CONFIG };
        try {
          const cfgMeta = await getNormalizedSiteAndCommentsConfig(env);
          commentsCfg = cfgMeta.comments;
        } catch {
          // Gunakan default
        }

        const resolvedVisibility = resolveArticleVisibilityWorker(site, commentsCfg, note);
        const isArticleLocked = Array.isArray(commentsCfg.lockedSlugs)
          ? commentsCfg.lockedSlugs.includes(note.slug)
          : false;

        let initialComments = [];
        let approvedCommentCount = 0;
        if (resolvedVisibility.comments) {
          try {
            const thread = await fetchPublicThreadComments(env, note.slug, 15);
            initialComments = thread.comments;
            approvedCommentCount = thread.totalCount;
          } catch {
            initialComments = [];
            approvedCommentCount = 0;
          }
        }

        const forwardedUa = String(request.headers.get('X-Original-User-Agent') || '').trim();
        const forwardedReferer = String(request.headers.get('X-Original-Referer') || '').trim();
        const forwardedCountry = String(request.headers.get('X-Original-Country') || '').trim();
        const isEdgeBot = Boolean(forwardedUa) && detectBot(forwardedUa).viewerType === 'bot';
        if (isEdgeBot) {
          await logPageView(
            request,
            env,
            note.slug,
            forwardedReferer,
            forwardedUa,
            forwardedCountry
          );
        }

        return jsonResponse(
          {
            found: true,
            kind: 'note',
            title: articleCopy.metaTitle,
            ogTitle: articleCopy.ogTitle,
            description: articleCopy.metaDescription,
            ogDescription: articleCopy.socialHook,
            ogImage: articleImage,
            imageType: articleImgMeta.imageType,
            ogImageWidth: articleImgMeta.ogImageWidth,
            ogImageHeight: articleImgMeta.ogImageHeight,
            imageAlt: note.title,
            ogType: 'article',
            canonicalUrl: `${baseUrl}/note/${encodeURIComponent(note.slug)}`,
            robots: 'index, follow',
            siteName,
            author: String(note.author || siteAuthor).trim() || siteAuthor,
            publishedTime: note.createdAt || note.updatedAt,
            modifiedTime: note.updatedAt,
            updatedTime: note.updatedAt,
            tags: Array.isArray(note.tags) ? note.tags : [],
            tocItems: resolvedVisibility.toc ? extractPublicTocItemsForSeoWorker(note.contentMd) : [],
            locale,
            shortLang,
            initialComments,
            approvedCommentCount,
            includeCommentsInJsonLd:
              resolvedVisibility.comments && commentsCfg.includeInJsonLd !== false,
            commentsPublicConfig: {
              enabled: resolvedVisibility.comments,
              moderationMode: commentsCfg.moderationMode,
              minChars: commentsCfg.minChars,
              minWords: commentsCfg.minWords,
              maxChars: commentsCfg.maxChars,
              requireTurnstile: commentsCfg.requireTurnstile !== false,
              turnstileSiteKey: commentsCfg.turnstileSiteKey || '',
              turnstileServerConfigured: Boolean(String(env.TURNSTILE_SECRET_KEY || '').trim()),
              isArticleLocked,
            },
            ...(customSnippetsForPage ? { customSnippets: customSnippetsForPage } : {}),
          },
          200,
          request,
          env,
          {
            'Cache-Control': isEdgeBot
              ? 'no-store'
              : 'public, max-age=60, stale-while-revalidate=300',
          }
        );
      }

      // Selalu prioritaskan hasil racikan live dari publishedNotes saat artikel ada
      const resolvedHomeTitle =
        publishedNotes.length > 0
          ? frontpageCopy.metaTitle
          : site.frontpageSeoTitle || frontpageCopy.metaTitle;
      const resolvedHomeOgTitle =
        publishedNotes.length > 0
          ? frontpageCopy.ogTitle
          : site.frontpageOgTitle || frontpageCopy.ogTitle;
      const resolvedHomeDesc =
        publishedNotes.length > 0
          ? frontpageCopy.metaDescription
          : site.frontpageSeoDescription || frontpageCopy.metaDescription;
      const resolvedHomeHook =
        publishedNotes.length > 0
          ? frontpageCopy.socialHook
          : site.frontpageSocialHook || frontpageCopy.socialHook;

      if ((cleanPath === '/' || Boolean(tagPathMatch)) && resolvedTagFilter) {
        const tagMatches = publishedNotes.filter((n) =>
          (n.tags || []).some((t) => String(t).toLowerCase() === resolvedTagFilter.toLowerCase())
        );
        const tagKey = resolvedTagFilter.toLowerCase();
        const tagDescMap =
          site && site.tagDescriptions && typeof site.tagDescriptions === 'object'
            ? site.tagDescriptions
            : {};
        let customTagDesc = String(tagDescMap[tagKey] || '').trim();
        if (!customTagDesc) {
          for (const [k, v] of Object.entries(tagDescMap)) {
            if (String(k || '').trim().replace(/^#+/, '').toLowerCase() === tagKey && String(v || '').trim()) {
              customTagDesc = String(v).trim();
              break;
            }
          }
        }
        const isIndexableTag = tagMatches.length >= TAG_INDEX_MIN_NOTES;
        const tagTitle = isEn
          ? `Topic #${resolvedTagFilter} (${tagMatches.length} Notes) — ${siteName}`
          : `Topik #${resolvedTagFilter} (${tagMatches.length} Catatan) — ${siteName}`;
        const tagHook = customTagDesc
          ? customTagDesc
          : isEn
          ? `Curated notes tagged #${resolvedTagFilter} on ${siteName}${
              tagMatches[0]?.title ? `, starting with "${tagMatches[0].title}".` : '.'
            }`
          : `Kumpulan catatan bertopik #${resolvedTagFilter} di ${siteName}${
              tagMatches[0]?.title ? `, termasuk "${tagMatches[0].title}".` : '.'
            }`;

        return jsonResponse(
          {
            found: true,
            kind: 'tag-filter',
            title: tagTitle,
            ogTitle: tagTitle,
            description: clampSentenceWorker(tagHook, 160),
            ogDescription: clampSentenceWorker(tagHook, 220),
            ogImage: frontpageImageUrl,
            imageType: frontpageImgMeta.imageType,
            ogImageWidth: frontpageImgMeta.ogImageWidth,
            ogImageHeight: frontpageImgMeta.ogImageHeight,
            imageAlt: `${siteName} #${resolvedTagFilter}`,
            ogType: 'website',
            canonicalUrl: `${baseUrl}/tag/${encodeURIComponent(resolvedTagFilter)}`,
            robots: isIndexableTag ? 'index, follow' : 'noindex, follow',
            tagArticleCount: tagMatches.length,
            siteName,
            author: siteAuthor,
            updatedTime: tagMatches[0]?.updatedAt || latestUpdatedIso,
            locale,
            shortLang,
            initialNotes: publishedNotes.slice(0, 40).map(mapNoteToFrontpagePreloadCard),
            ...(customSnippetsForPage ? { customSnippets: customSnippetsForPage } : {}),
          },
          200,
          request,
          env,
          { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
        );
      }

      const tagCountMap = new Map();
      for (const n of publishedNotes) {
        const seen = new Set();
        for (const raw of Array.isArray(n.tags) ? n.tags : []) {
          const display = String(raw || '').trim().replace(/^#+/, '');
          const key = display.toLowerCase();
          if (!key || seen.has(key)) continue;
          seen.add(key);
          const existing = tagCountMap.get(key);
          if (existing) {
            existing.count += 1;
          } else {
            tagCountMap.set(key, { name: display, key, count: 1 });
          }
        }
      }
      const tagDescLookup = new Map();
      if (site && site.tagDescriptions && typeof site.tagDescriptions === 'object') {
        for (const [k, v] of Object.entries(site.tagDescriptions)) {
          const cleanK = String(k || '').trim().replace(/^#+/, '').toLowerCase();
          const cleanV = String(v || '').trim();
          if (cleanK && cleanV) tagDescLookup.set(cleanK, cleanV);
        }
      }
      const forceShowSet = new Set(
        Array.isArray(site?.tagArchiveForceShow)
          ? site.tagArchiveForceShow
              .map((t) => String(t || '').trim().replace(/^#+/, '').toLowerCase())
              .filter(Boolean)
          : []
      );
      const tagItems = Array.from(tagCountMap.values())
        .filter(
          (item) =>
            (item.count >= TAG_INDEX_MIN_NOTES && tagDescLookup.has(item.key)) ||
            forceShowSet.has(item.key)
        )
        .map(({ name, count }) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      const topTagSample = tagItems
        .slice(0, 4)
        .map((t) => `#${t.name}`)
        .join(', ');

      const staticPages = {
        '/tags': {
          title:
            tagItems.length > 0
              ? `${isEn ? `Tag Archive (${tagItems.length} Topics)` : `Arsip Tag (${tagItems.length} Topik)`} — ${siteName}`
              : `${isEn ? 'Tag Archive' : 'Arsip Tag'} — ${siteName}`,
          description:
            tagItems.length > 0
              ? clampSentenceWorker(
                  isEn
                    ? `Browse ${publishedNotes.length} curated notes across ${tagItems.length} topics on ${siteName}, including ${topTagSample}. Structured tag index for fast topic discovery.`
                    : `Jelajahi ${publishedNotes.length} catatan dalam ${tagItems.length} topik di ${siteName}, termasuk ${topTagSample}. Direktori tag terstruktur untuk navigasi cepat.`,
                  158
                )
              : isEn
              ? `Browse all ${siteName} technical notes and developer guides organized cleanly by topic and tags for structured discovery.`
              : `Jelajahi seluruh catatan teknis dan panduan developer di ${siteName} yang dikelompokkan rapi berdasarkan topik dan tag.`,
        },
        '/about': {
          title: `${isEn ? 'About Us' : 'Tentang Kami'} — ${siteName}`,
          description: isEn
            ? `About ${siteName}, editorial vision, and author profile (${siteAuthor}).`
            : `Tentang ${siteName}, visi penulisan, dan profil penulis (${siteAuthor}).`,
        },
        '/privacy': {
          title: `${isEn ? 'Privacy Policy' : 'Kebijakan Privasi'} — ${siteName}`,
          description: isEn
            ? `Privacy policy, client-side encryption standards, and data protection on ${siteName}.`
            : `Kebijakan privasi, enkripsi catatan, dan pengelolaan data pengunjung di ${siteName}.`,
        },
        '/terms': {
          title: `${isEn ? 'Terms & Conditions' : 'Syarat & Ketentuan'} — ${siteName}`,
          description: isEn
            ? `Terms of use, content licensing, and reading guidelines on ${siteName}.`
            : `Syarat & ketentuan penggunaan, hak cipta tulisan, dan pedoman akses di ${siteName}.`,
        },
        '/disclaimer': {
          title: `Disclaimer — ${siteName}`,
          description: isEn
            ? `Editorial disclaimer and technical information scope on ${siteName}.`
            : `Sangkalan editorial dan batas tanggung jawab informasi pada ${siteName}.`,
        },
        '/contact': {
          title: `${isEn ? 'Contact' : 'Kontak'} — ${siteName}`,
          description: isEn
            ? `Reach the author of ${siteName} for collaboration, feedback, or questions.`
            : `Hubungi pengelola ${siteName} untuk kolaborasi, masukan, atau pertanyaan.`,
        },
        '/guide': {
          title: `${isEn ? 'Deployment Guide' : 'Panduan Deploy'} — ${siteName}`,
          description: isEn
            ? `Step-by-step guide to deploy ${siteName} to GitHub Pages, Cloudflare Pages, and Cloudflare D1.`
            : `Panduan lengkap deploy ${siteName} ke GitHub Pages, Cloudflare Pages, dan Cloudflare D1.`,
        },
        '/seo': {
          title: `Sitemap & JSON-LD — ${siteName}`,
          description: isEn
            ? `Inspect live JSON-LD TechArticle schema, hreflang tags, and sitemap.xml output for ${siteName}.`
            : `Inspeksi JSON-LD TechArticle, tag hreflang, dan generator sitemap.xml otomatis di ${siteName}.`,
        },
        '/admin': {
          title: `Editor Room — ${siteName}`,
          description: stripOuterQuotesWorker(site.description) || resolvedHomeDesc,
        },
      };

      const customPage = staticPages[cleanPath];
      const canonicalUrl = cleanPath === '/' ? `${baseUrl}/` : `${baseUrl}${cleanPath}`;
      const shouldIncludePreloadNotes = cleanPath === '/' || cleanPath === '/tags';
      const pageRobots =
        isAdmin || cleanPath === '/guide' || cleanPath === '/seo'
          ? 'noindex, nofollow'
          : cleanPath === '/tags' || (cleanPath === '/' && Boolean(queryFilter))
          ? 'noindex, follow'
          : 'index, follow';

      return jsonResponse(
        {
          found: true,
          kind: cleanPath === '/tags' ? 'tags' : cleanPath === '/' ? 'home' : 'page',
          title: customPage?.title || resolvedHomeTitle,
          ogTitle: customPage?.title || resolvedHomeOgTitle,
          description: customPage?.description || resolvedHomeDesc,
          ogDescription: customPage?.description || resolvedHomeHook,
          ogImage: frontpageImageUrl,
          imageType: frontpageImgMeta.imageType,
          ogImageWidth: frontpageImgMeta.ogImageWidth,
          ogImageHeight: frontpageImgMeta.ogImageHeight,
          imageAlt: customPage?.title || resolvedHomeOgTitle || siteName,
          ogType: 'website',
          canonicalUrl,
          robots: pageRobots,
          siteName,
          author: siteAuthor,
          updatedTime: latestUpdatedIso,
          locale,
          shortLang,
          ...(cleanPath === '/tags' && tagItems.length > 0
            ? {
                tagItems: tagItems.slice(0, 40),
              }
            : {}),
          ...(shouldIncludePreloadNotes
            ? { initialNotes: publishedNotes.slice(0, 40).map(mapNoteToFrontpagePreloadCard) }
            : {}),
          ...(customSnippetsForPage ? { customSnippets: customSnippetsForPage } : {}),
        },
        200,
        request,
        env,
        { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
      );
    }

    // 13. Dinamis ads.txt untuk verifikasi Google AdSense
    if (path === '/ads.txt' && request.method === 'GET') {
      let rawPub = String(env.ADSENSE_PUBLISHER_ID || '').trim().toLowerCase();
      if (!rawPub) {
        try {
          const row = await env.DB.prepare(
            'SELECT config_json FROM site_config WHERE id = ?1 LIMIT 1'
          )
            .bind('default')
            .first();
          if (row && row.config_json) {
            const parsed = JSON.parse(row.config_json);
            rawPub = String(parsed?.adsense?.publisherId || '').trim().toLowerCase();
          }
        } catch {
          // Abaikan jika tabel belum ada
        }
      }
      const m = rawPub.match(/^(?:ca-)?pub-(\d{10,20})$/);
      const body = m
        ? `google.com, pub-${m[1]}, DIRECT, f08c47fec0942fa0\n`
        : `# Setel env.ADSENSE_PUBLISHER_ID pada Worker atau kelola public/ads.txt di frontend.\n`;
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    // 14. Komentar Pembaca (Publik: GET ber-cache & POST dengan SEO Value Gate + Turnstile)
    if (path === '/api/comments' && request.method === 'GET') {
      const slug = String(url.searchParams.get('slug') || '')
        .trim()
        .toLowerCase();
      if (!slug || !isValidSlug(slug)) {
        return jsonResponse({ error: 'Slug artikel tidak valid.' }, 400, request, env);
      }

      const rawLimit = Number(url.searchParams.get('limit') || 15);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(30, Math.round(rawLimit))) : 15;
      const cursorCreatedAt = String(url.searchParams.get('cursorCreatedAt') || '').trim();
      const cursorId = String(url.searchParams.get('cursorId') || '').trim();
      const bypassCache = url.searchParams.get('fresh') === '1';

      const cacheUrl = `${url.origin}/api/comments?slug=${encodeURIComponent(slug)}&limit=${limit}${
        cursorCreatedAt ? `&cursorCreatedAt=${encodeURIComponent(cursorCreatedAt)}` : ''
      }${cursorId ? `&cursorId=${encodeURIComponent(cursorId)}` : ''}`;

      if (!bypassCache && typeof caches !== 'undefined' && caches.default) {
        try {
          const cached = await caches.default.match(new Request(cacheUrl));
          if (cached) {
            const headers = new Headers(cached.headers);
            for (const [k, v] of Object.entries(corsHeaders(request, env))) {
              headers.set(k, v);
            }
            return new Response(cached.body, { status: cached.status, headers });
          }
        } catch {
          // Lanjut ambil langsung dari D1
        }
      }

      await ensureNotesVisibilityColumn(env);
      const { site, comments: commentsCfg } = await getNormalizedSiteAndCommentsConfig(env);
      const noteRowForVisibility = await env.DB.prepare(
        'SELECT slug, status, tags_json, visibility_json FROM notes WHERE slug = ?1 LIMIT 1'
      )
        .bind(slug)
        .first();
      const resolvedVisibility = resolveArticleVisibilityWorker(
        site,
        commentsCfg,
        noteRowForVisibility
      );
      const isArticleLocked = Array.isArray(commentsCfg.lockedSlugs)
        ? commentsCfg.lockedSlugs.includes(slug)
        : false;

      const publicSettings = {
        enabled: resolvedVisibility.comments,
        moderationMode: commentsCfg.moderationMode,
        minChars: commentsCfg.minChars,
        minWords: commentsCfg.minWords,
        maxChars: commentsCfg.maxChars,
        requireTurnstile: commentsCfg.requireTurnstile !== false,
        turnstileSiteKey: commentsCfg.turnstileSiteKey || '',
        turnstileServerConfigured: Boolean(String(env.TURNSTILE_SECRET_KEY || '').trim()),
        isArticleLocked,
      };

      if (!resolvedVisibility.comments) {
        return jsonResponse(
          {
            comments: [],
            totalCount: 0,
            hasMore: false,
            nextCursor: null,
            settings: publicSettings,
          },
          200,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }

      const thread = await fetchPublicThreadComments(env, slug, limit, cursorCreatedAt, cursorId);
      const response = jsonResponse(
        {
          ...thread,
          settings: publicSettings,
        },
        200,
        request,
        env,
        {
          'Cache-Control': bypassCache
            ? 'no-store'
            : 'public, max-age=30, stale-while-revalidate=120',
        }
      );

      if (!bypassCache && typeof caches !== 'undefined' && caches.default) {
        try {
          await caches.default.put(new Request(cacheUrl), response.clone());
        } catch {
          // Abaikan bila Cache API tidak tersedia di lingkungan lokal
        }
      }

      return response;
    }

    if (path === '/api/comments' && request.method === 'POST') {
      const rlCtx = await getRateLimitContext(request, env);
      if (isCommentPostFlood(rlCtx.ipHash)) {
        return jsonResponse(
          { error: 'Terlalu banyak permintaan komentar dari jaringan Anda. Coba lagi sebentar.' },
          429,
          request,
          env,
          { 'Retry-After': '60', 'Cache-Control': 'no-store' }
        );
      }

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_COMMENT_PAYLOAD_BYTES);
      } catch (err) {
        if (err && err.message === 'PAYLOAD_TOO_LARGE') {
          return jsonResponse({ error: 'Ukuran komentar terlalu besar.' }, 413, request, env);
        }
        return jsonResponse({ error: 'Format data komentar tidak valid.' }, 400, request, env);
      }

      // Honeypot tersembunyi untuk bot primitif
      if (String(body?.website || '').trim()) {
        return jsonResponse({ error: 'Permintaan tidak valid.' }, 400, request, env);
      }

      const slug = String(body?.articleSlug || '')
        .trim()
        .toLowerCase();
      if (!slug || !isValidSlug(slug)) {
        return jsonResponse({ error: 'Artikel tujuan komentar tidak valid.' }, 400, request, env);
      }

      await ensureNotesVisibilityColumn(env);
      const { site, comments: commentsCfg } = await getNormalizedSiteAndCommentsConfig(env);
      const noteRow = await env.DB.prepare(
        "SELECT slug, status, tags_json, visibility_json FROM notes WHERE slug = ?1 AND status = 'published' LIMIT 1"
      )
        .bind(slug)
        .first();
      if (!noteRow) {
        return jsonResponse(
          { error: 'Artikel tidak ditemukan atau belum dipublikasikan.' },
          404,
          request,
          env
        );
      }

      const resolvedVisibility = resolveArticleVisibilityWorker(site, commentsCfg, noteRow);
      if (!resolvedVisibility.comments) {
        return jsonResponse(
          { error: 'Fitur komentar dinonaktifkan untuk artikel ini.' },
          403,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }
      if (commentsCfg.moderationMode === 'frozen') {
        return jsonResponse(
          { error: 'Kolom komentar sedang dalam mode baca-saja sementara.' },
          403,
          request,
          env
        );
      }
      if (Array.isArray(commentsCfg.lockedSlugs) && commentsCfg.lockedSlugs.includes(slug)) {
        return jsonResponse(
          { error: 'Komentar untuk artikel ini telah ditutup oleh pengelola.' },
          403,
          request,
          env
        );
      }

      await ensureCommentsTable(env);

      let parentId = body?.parentId ? String(body.parentId).trim() : null;
      if (parentId) {
        const parentRow = await env.DB.prepare(
          "SELECT id, parent_id, status FROM comments WHERE id = ?1 AND article_slug = ?2 AND status = 'approved' LIMIT 1"
        )
          .bind(parentId, slug)
          .first();
        if (!parentRow) {
          return jsonResponse(
            { error: 'Komentar yang ingin dibalas sudah tidak tersedia.' },
            404,
            request,
            env
          );
        }
        // Pertahankan 1 tingkat balasan agar struktur DOM & mobile tetap rapi
        if (parentRow.parent_id) {
          parentId = String(parentRow.parent_id);
        }
      }

      // Layer 1–3: Evaluasi kualitas SEO, anti-link, & keamanan AdSense sebelum verifikasi/simpan
      const scan = scanFieldSecurityAndSeo(body?.authorName, body?.content, commentsCfg);
      if (!scan.ok) {
        return jsonResponse({ error: scan.error }, scan.status || 422, request, env, {
          'Cache-Control': 'no-store',
        });
      }

      // Verifikasi Cloudflare Turnstile bila diwajibkan dan secret terpasang pada Worker
      if (commentsCfg.requireTurnstile !== false) {
        const turnstileToken = String(
          body?.turnstileToken || request.headers.get('X-Turnstile-Token') || ''
        ).trim();
        const tsResult = await verifyCommentTurnstile(
          turnstileToken,
          request,
          env,
          rlCtx.rawIp,
          site
        );
        if (!tsResult.ok) {
          return jsonResponse({ error: tsResult.error }, 403, request, env, {
            'Cache-Control': 'no-store',
          });
        }
      }

      // Layer 4a: Rate limit D1 per ip_hash (cooldown 30 detik & batas per jam)
      const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const latestByIp = await env.DB.prepare(
        'SELECT created_at FROM comments WHERE ip_hash = ?1 ORDER BY created_at DESC LIMIT 1'
      )
        .bind(rlCtx.ipHash)
        .first();
      if (latestByIp?.created_at) {
        const elapsedMs = Date.now() - Date.parse(latestByIp.created_at);
        if (Number.isFinite(elapsedMs) && elapsedMs < 30_000) {
          const waitSec = Math.max(1, Math.ceil((30_000 - elapsedMs) / 1000));
          return jsonResponse(
            { error: `Harap tunggu ${waitSec} detik sebelum mengirim komentar berikutnya.` },
            429,
            request,
            env,
            { 'Retry-After': String(waitSec), 'Cache-Control': 'no-store' }
          );
        }
      }

      const hourCountRow = await env.DB.prepare(
        'SELECT COUNT(*) AS total FROM comments WHERE ip_hash = ?1 AND created_at >= ?2'
      )
        .bind(rlCtx.ipHash, oneHourAgoIso)
        .first();
      if (Number(hourCountRow?.total || 0) >= commentsCfg.maxCommentsPerHour) {
        return jsonResponse(
          {
            error: `Batas maksimal ${commentsCfg.maxCommentsPerHour} komentar per jam telah tercapai. Silakan coba lagi nanti.`,
          },
          429,
          request,
          env,
          { 'Retry-After': '1800', 'Cache-Control': 'no-store' }
        );
      }

      // Layer 4b: Tolak komentar duplikat pada artikel yang sama
      const { results: recentRows } = await env.DB.prepare(
        'SELECT content FROM comments WHERE article_slug = ?1 ORDER BY created_at DESC LIMIT 100'
      )
        .bind(slug)
        .all();
      const isDuplicate = (recentRows || []).some(
        (r) => normalizeCommentScanText(r.content).collapsed === scan.normalizedFingerprint
      );
      if (isDuplicate) {
        return jsonResponse(
          { error: 'Komentar serupa sudah pernah dikirim pada artikel ini.' },
          409,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }

      const finalStatus =
        commentsCfg.moderationMode === 'auto-clean' && !scan.flagReason ? 'approved' : 'pending';
      const id = `cmt-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO comments (
           id, article_slug, parent_id, author_name, author_role,
           content, status, is_pinned, flag_reason, ip_hash, created_at
         ) VALUES (?1, ?2, ?3, ?4, 'guest', ?5, ?6, 0, ?7, ?8, ?9)`
      )
        .bind(
          id,
          slug,
          parentId,
          scan.cleanAuthorName,
          scan.cleanContent,
          finalStatus,
          scan.flagReason,
          rlCtx.ipHash,
          nowIso
        )
        .run();

      if (finalStatus === 'approved') {
        await purgeArticleCommentCaches(request, env, slug, site);
      }

      const publicComment =
        finalStatus === 'approved'
          ? {
              id,
              articleSlug: slug,
              parentId,
              authorName: scan.cleanAuthorName,
              authorRole: 'guest',
              content: scan.cleanContent,
              isPinned: false,
              createdAt: nowIso,
            }
          : null;

      return jsonResponse(
        {
          ok: true,
          status: finalStatus,
          message:
            finalStatus === 'approved'
              ? 'Terima kasih! Komentar Anda langsung terbit.'
              : 'Terima kasih! Komentar Anda masuk antrean moderasi dan akan tampil setelah ditinjau.',
          comment: publicComment,
        },
        201,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 15. Endpoint Moderasi Komentar (Editor Room Only)
    if (path === '/api/admin/comments' && request.method === 'GET') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      await ensureCommentsTable(env);

      const statusFilter = String(url.searchParams.get('status') || 'pending').trim().toLowerCase();
      const slugFilter = String(url.searchParams.get('slug') || '')
        .trim()
        .toLowerCase();
      const qFilter = String(url.searchParams.get('q') || '')
        .trim()
        .toLowerCase();
      const rawLimit = Number(url.searchParams.get('limit') || 50);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.round(rawLimit))) : 50;

      const countsRow = await env.DB.prepare(
        `SELECT
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
           SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_count,
           SUM(CASE WHEN status = 'spam' THEN 1 ELSE 0 END) AS spam_count,
           COUNT(*) AS total_count
         FROM comments`
      ).first();

      const whereClauses = [];
      const binds = [];

      if (statusFilter === 'pending' || statusFilter === 'approved' || statusFilter === 'spam') {
        binds.push(statusFilter);
        whereClauses.push(`c.status = ?${binds.length}`);
      }
      if (slugFilter && isValidSlug(slugFilter)) {
        binds.push(slugFilter);
        whereClauses.push(`c.article_slug = ?${binds.length}`);
      }
      if (qFilter) {
        const likeVal = `%${qFilter}%`;
        binds.push(likeVal, likeVal, likeVal);
        const idx1 = binds.length - 2;
        const idx2 = binds.length - 1;
        const idx3 = binds.length;
        whereClauses.push(
          `(LOWER(c.author_name) LIKE ?${idx1} OR LOWER(c.content) LIKE ?${idx2} OR LOWER(c.article_slug) LIKE ?${idx3})`
        );
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
      binds.push(limit);
      const limitPlaceholder = `?${binds.length}`;

      const sql = `
        SELECT c.id, c.article_slug, c.parent_id, c.author_name, c.author_role,
               c.content, c.status, c.is_pinned, c.flag_reason, c.created_at,
               n.title AS article_title
        FROM comments c
        LEFT JOIN notes n ON n.slug = c.article_slug
        ${whereSql}
        ORDER BY c.is_pinned DESC, c.created_at DESC
        LIMIT ${limitPlaceholder}
      `;

      const { results } = await env.DB.prepare(sql)
        .bind(...binds)
        .all();

      const items = (results || []).map((row) => ({
        ...extractAdminCommentRow(row),
        articleTitle: row.article_title ? String(row.article_title) : row.article_slug,
      }));

      return jsonResponse(
        {
          items,
          counts: {
            pending: Number(countsRow?.pending_count || 0),
            approved: Number(countsRow?.approved_count || 0),
            spam: Number(countsRow?.spam_count || 0),
            total: Number(countsRow?.total_count || 0),
          },
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (path === '/api/admin/comments/action' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_SMALL_PAYLOAD_BYTES);
      } catch {
        return jsonResponse({ error: 'Format payload moderasi tidak valid.' }, 400, request, env);
      }

      await ensureCommentsTable(env);
      const action = String(body?.action || '').trim();
      const id = String(body?.id || '').trim();
      const { site } = await getNormalizedSiteAndCommentsConfig(env);

      if (action === 'purge-spam') {
        const cutoffIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const delRes = await env.DB.prepare(
          "DELETE FROM comments WHERE status = 'spam' AND created_at < ?1"
        )
          .bind(cutoffIso)
          .run();
        return jsonResponse(
          { ok: true, deleted: Number(delRes?.meta?.changes || 0) },
          200,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }

      if (!id) {
        return jsonResponse({ error: 'ID komentar wajib diisi.' }, 400, request, env);
      }

      const existing = await env.DB.prepare(
        'SELECT id, article_slug, status FROM comments WHERE id = ?1 LIMIT 1'
      )
        .bind(id)
        .first();
      if (!existing) {
        return jsonResponse({ error: 'Komentar tidak ditemukan.' }, 404, request, env);
      }

      if (action === 'approve') {
        await env.DB.prepare(
          "UPDATE comments SET status = 'approved', flag_reason = NULL WHERE id = ?1"
        )
          .bind(id)
          .run();
      } else if (action === 'spam') {
        await env.DB.prepare("UPDATE comments SET status = 'spam', is_pinned = 0 WHERE id = ?1")
          .bind(id)
          .run();
      } else if (action === 'pin') {
        await env.DB.prepare(
          "UPDATE comments SET is_pinned = 1, status = 'approved' WHERE id = ?1"
        )
          .bind(id)
          .run();
      } else if (action === 'unpin') {
        await env.DB.prepare('UPDATE comments SET is_pinned = 0 WHERE id = ?1').bind(id).run();
      } else if (action === 'delete') {
        await env.DB.prepare('DELETE FROM comments WHERE id = ?1 OR parent_id = ?1')
          .bind(id)
          .run();
      } else {
        return jsonResponse({ error: 'Aksi moderasi tidak dikenali.' }, 400, request, env);
      }

      await purgeArticleCommentCaches(request, env, existing.article_slug, site);
      return jsonResponse({ ok: true }, 200, request, env, { 'Cache-Control': 'no-store' });
    }

    if (path === '/api/admin/comments/reply' && request.method === 'POST') {
      const authCheck = await requireAdminAuth(request, env);
      if (!authCheck.ok) {
        return authCheck.response;
      }

      let body;
      try {
        body = await readJsonWithLimit(request, MAX_COMMENT_PAYLOAD_BYTES);
      } catch {
        return jsonResponse({ error: 'Format balasan admin tidak valid.' }, 400, request, env);
      }

      await ensureCommentsTable(env);

      const parentId = String(body?.parentId || '').trim();
      const content = String(body?.content || '').trim();
      if (!parentId || content.length < 2 || content.length > 2500) {
        return jsonResponse(
          { error: 'Balasan admin harus berisi 2 hingga 2500 karakter.' },
          400,
          request,
          env
        );
      }

      const parentRow = await env.DB.prepare(
        'SELECT id, article_slug, parent_id FROM comments WHERE id = ?1 LIMIT 1'
      )
        .bind(parentId)
        .first();
      if (!parentRow) {
        return jsonResponse({ error: 'Komentar induk tidak ditemukan.' }, 404, request, env);
      }

      const targetParentId = parentRow.parent_id ? String(parentRow.parent_id) : String(parentRow.id);
      const { site } = await getNormalizedSiteAndCommentsConfig(env);
      const adminAuthorName =
        String(body?.authorName || site.author || site.title || 'Penulis').trim().slice(0, 60) ||
        'Penulis';

      // Setujui otomatis komentar induk bila dibalas oleh Admin
      await env.DB.prepare("UPDATE comments SET status = 'approved' WHERE id = ?1")
        .bind(targetParentId)
        .run();

      const replyId = `cmt-adm-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO comments (
           id, article_slug, parent_id, author_name, author_role,
           content, status, is_pinned, flag_reason, ip_hash, created_at
         ) VALUES (?1, ?2, ?3, ?4, 'admin', ?5, 'approved', 0, NULL, 'admin-verified', ?6)`
      )
        .bind(replyId, parentRow.article_slug, targetParentId, adminAuthorName, content, nowIso)
        .run();

      await purgeArticleCommentCaches(request, env, parentRow.article_slug, site);

      return jsonResponse(
        {
          ok: true,
          reply: {
            id: replyId,
            articleSlug: parentRow.article_slug,
            parentId: targetParentId,
            authorName: adminAuthorName,
            authorRole: 'admin',
            content,
            isPinned: false,
            createdAt: nowIso,
          },
        },
        201,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404, request, env);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      archiveOldPageViews(env, STATS_RETENTION_DAYS, { maxBatches: 25 }).catch(() => {})
    );
  },
};
