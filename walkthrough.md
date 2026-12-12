# Security Summary

**Reviewed Files**: 9 (`worker.js`, `functions/[[path]].js`, `schema.sql`, `public/config.js`, `src/components/AdminLoginModal.tsx`, `src/components/AdminDashboard.tsx`, `src/lib/crypto.ts`, `src/lib/config.ts`, `src/lib/storage/adapter.ts`)
**Issues Resolved**: 4 (plus 2 infrastructure/secret configuration follow-ups)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Isolate Rate-Limit Reset | `worker.js` | 139–172 | Failed login counters were read only from per-isolate in-memory state (`isolateAuthGuard`) and overwrote D1 `auth_rate_limits`, allowing requests across different Cloudflare edge POPs or cold starts to reset the counter to `1`. | High | Fixed | Replaced counter updates with an atomic `INSERT ... ON CONFLICT DO UPDATE` statement in D1 using sortable UTC timestamps and progressive thresholds so all edge isolates share a single authoritative counter. |
| Distributed, Subnet & Header Spoof Bypass | `worker.js` | 96–172 | Rate limiting tracked only single exact IPs (with `X-Forwarded-For` fallback) and used a flat 15-minute lockout, leaving `/admin` vulnerable to IPv6 `/64` rotation, distributed proxy/botnet pools, and header spoofing outside Cloudflare. | High | Fixed | Removed spoofable `X-Forwarded-For` fallback for auth checks, added multi-scope rate limiting across exact IP, IPv6 `/64`, IPv4 `/24`, and a global 10-minute circuit breaker with progressive lockout tiers (`15m -> 1h -> 6h -> 24h`), plus optional Cloudflare Turnstile enforcement (`TURNSTILE_SECRET_KEY`). |
| Unthrottled Draft Endpoint Auth Probe | `worker.js` | 1546–1551 | `GET /api/notes/:slug` checked `Authorization` for draft notes without checking or recording lockout state, creating an unthrottled endpoint to guess `ADMIN_SECRET`. | High | Fixed | Enforced multi-scope lockout checks and failure recording whenever an `Authorization` header is supplied on draft note lookups, and unified all write/stats/config endpoints behind `requireAdminAuth`. |
| Short Local Passphrase Setup Floor | `src/components/AdminLoginModal.tsx`, `src/components/AdminDashboard.tsx` | 182, 1347 | Newly created local Editor Room passphrases (whose `PBKDF2_V1` hash can be stored in publicly readable `public/config.js`) accepted 8-character passwords. | Medium | Fixed | Raised the minimum length for newly created local passphrases to 12 characters with explicit guidance not to reuse personal passwords; production deployments should stay on Mode B (`ADMIN_SECRET` >= 32 random chars) or Mode A (GitHub Fine-Grained PAT). |
| Production Edge WAF & Secret Hygiene | `worker.js`, Cloudflare Dashboard | — | `ALLOWED_ORIGIN` defaults to `*` if unset, and automated botnets can still invoke the Worker up to the global circuit breaker unless blocked earlier at the Cloudflare edge or protected with high-entropy secrets. | High | Needs Follow-Up | Set `ADMIN_SECRET` to >= 32 random characters, restrict `ALLOWED_ORIGIN` to the exact site domain (`https://roy.wikan.web.id`), deploy the updated `worker.js`, and add a Cloudflare WAF Rate Limiting Rule + optional `TURNSTILE_SECRET_KEY`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Constant-Time Secret Verification | `worker.js` | `timingSafeEqual` hashes both the incoming Bearer token and `env.ADMIN_SECRET` with SHA-256 and compares every byte without short-circuiting. |
| Server-Enforced Data Boundary | `worker.js` | Even if a user bypasses client-side `/admin` routing in browser storage, all D1 writes, config updates, image uploads/deletes, stats, and draft reads are rejected (`401`/`404`/`429`) unless a valid `ADMIN_SECRET` is verified on the Worker. |
| Offline Client Hashing | `src/lib/crypto.ts` | New local passphrases use 210,000-iteration PBKDF2-HMAC-SHA256 with a 16-byte random salt and constant-time comparison. |
| Dependency Security | `bun.lock` | `bun audit` checked all 265 resolved packages and reported 0 known vulnerabilities. |

## PoC Verification

### 1. Multi-Isolate Counter Accumulation & IPv6 `/64` Rotation Defense

#### Summary
| Field | Value |
|---|---|
| Issue Type | Rate-Limit Bypass via Edge Isolate Distribution / IPv6 Address Rotation |
| Impact | High |
| Affected File | `worker.js:175-347` |
| Test Scenario | Repeated invalid `Authorization: Bearer guess` calls sent to `POST /api/auth/verify` across distinct Worker isolates and rotating addresses within the same `2001:db8:abcd:0001::/64` subnet |

#### How It Was Fixed
`getRateLimitContext` extracts only `CF-Connecting-IP`, normalizes IPv6 addresses to `/64` and IPv4 addresses to `/24`, hashes each scope with a SHA-256 domain-separated salt, and `recordBucketFailure` atomically increments `failures` and sets progressive `locked_until` timestamps directly inside D1 `auth_rate_limits`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with an incorrect Bearer token arrives at `POST /api/auth/verify` (`worker.js:1749`) | Enters `checkAuthLockout(rlCtx, env)` |
| 2 | `extractClientSubnet` (`worker.js:175`) maps rotating IPv6 hosts in the block to the same `/64` hash | Exact IP, `/64` subnet, and global keys resolved |
| 3 | `isAuthorized` returns `false`; `recordAuthFailure` runs atomic `ON CONFLICT(ip_hash) DO UPDATE` in D1 (`worker.js:287`) | D1 counter increments persistently across isolates; locks `/64` after 8 failures (`30m -> 2h -> 12h -> 24h`) |
| 4 | Subsequent requests from new IPs in the same `/64` hit `checkAuthLockout` (`worker.js:259`) | **Blocked with HTTP 429 & `Retry-After`** |

#### Conclusion
**Fix Verified** — Rotating addresses within an IPv6 `/64` block or spreading attempts across Worker isolates can no longer reset or evade D1 rate-limit counters.

### 2. Draft Endpoint Brute-Force Oracle Closed

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Rate-Limit Enforcement on Protected Endpoint |
| Impact | High |
| Affected File | `worker.js:1843-1870` |
| Test Scenario | Automated `GET /api/notes/<draft-slug>` requests carrying guessed `Authorization: Bearer <token>` headers |

#### How It Was Fixed
Draft lookups with an `Authorization` header now execute `checkAuthLockout` before testing `isAuthorized` and call `recordAuthFailure` on every invalid credential attempt, matching `POST /api/auth/verify` and all other admin endpoints.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `GET /api/notes/<slug>` (`worker.js:1830`) for a note with `status === 'draft'` | Enters draft authorization branch |
| 2 | Presence of `Authorization` triggers `checkAuthLockout(rlCtx, env)` (`worker.js:1851`) | Rejects locked callers with HTTP 429 before checking token |
| 3 | Invalid Bearer token fails `isAuthorized`; `recordAuthFailure(rlCtx, env)` executes (`worker.js:1862`) | Failure recorded atomically across IP, subnet, and global buckets; returns `404` |
| 4 | After 5 failures, further probes receive HTTP 429 | **Handled Safely** |

#### Conclusion
**Fix Verified** — Draft note endpoints can no longer be used as an unthrottled brute-force oracle for `ADMIN_SECRET`.
