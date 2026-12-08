# Security measures and error handling

The rules this platform keeps. Read this before changing sign-in, sign-up, billing, integrations or anything that touches another store's data. Every rule below is enforced **on the server**; hiding a button is never security.

## Security measures

**Accounts and sign-in**
- Passwords are hashed with scrypt; the plain password is never stored or logged. Minimum 8 characters, with a strength check (not the email, not repetitive, not one of the commonest leaked passwords).
- A sign-in creates a random session token held in an httpOnly cookie; only its hash is stored. Changing the password signs every other browser out.
- 5 wrong passwords lock the account for 15 minutes. Every failure shows one generic message and takes the same time, so nobody can discover which emails exist.
- Two-factor protection (authenticator app codes, RFC 6238) with single-use recovery codes. A used code cannot be replayed; wrong codes count towards the lockout. Turning it off needs the password and a current code. Lost phone and codes: `pnpm admin:reset-2fa`.
- Per-IP and per-account rate limits on sign-in, sign-up, codes, slug checks and OTP sending. The owner area (CSMI) is stricter.
- The platform owner login (CSMI) is separate from store logins: store staff cannot enter CSMI and platform staff cannot enter a store.

**Data**
- Every store-owned query is filtered by `storeId`. An id from another store never matches.
- Store owners' API keys (couriers, SMS, wallets) are encrypted with AES-256-GCM using `APP_SECRET`. Secrets never appear in error messages, logs or pages.
- Signed, short-lived tokens for the phone-verification cookie and the two-factor step; compared in constant time.
- Outbound requests only go to public https addresses (no internal networks), with timeouts and strict reply parsing.
- CSV exports neutralise spreadsheet formulas. User text is escaped in emails and pages.
- The audit log records every important change (who, what, when, before and after).

**Platform**
- Admin and CSMI pages send `noindex` and `no-store` headers.
- Scheduled jobs (`/api/cron/*`) refuse to run without a long `CRON_SECRET`; with no secret they are off.
- The public site exists only on the platform's own address (`PLATFORM_HOST`); on a store's address its pages return 404.

**Sign-up**
- Email is verified **before** a store exists; until then only a request exists (no store, no login), so nobody can squat an address or someone else's email.
- The emailed link works once, expires in 24 hours, and only its hash is stored. Opening the link does not use it up (a button must be pressed), so email scanners cannot consume it.
- Reserved store addresses (admin, csmi, api, www, courier and wallet names…) cannot be taken.
- Honeypot field, per-IP and per-email limits, a daily sign-up cap, and the same answer whether or not an email already has an account.
- CSMI kill switch (sign-ups closed by default) and optional manual approval. Without email set up, every sign-up needs approval.
- Passwords are hashed before the request is saved.

## Error handling

- Every server action returns a readable message and **changes nothing** on failure. Messages never reveal stack traces, secrets, or whether an email exists.
- Writes that must go together use one database transaction (for example: store + settings + checkout form + subscription + owner login).
- Repeatable jobs (billing, courier sync) are idempotent and run under a database lock so they never overlap. One failing store or parcel never stops the rest of the batch; failures are counted and shown.
- Outside services (couriers, SMS, email) get timeouts and strict reply parsing. An unknown or broken reply means "no change", never a guess.
- Booked-but-not-saved situations (a courier took the parcel but saving failed) tell the owner loudly, with the tracking number, so nothing is booked twice.
- A database problem on a public page shows a calm fallback ("plans are being prepared", sign-ups closed) instead of an error page.
- Pages read defensively: missing or malformed saved settings fall back to safe defaults (for example, sign-ups closed).

## Operator checklist
- Set `APP_SECRET` (never change it casually: saved keys become unreadable) and `CRON_SECRET`.
- Set `PLATFORM_HOST`, and `RESEND_API_KEY` with `MAIL_FROM` if you want email confirmation.
- Rotate the Neon password that was exposed earlier; keep the database and hosting in the same region.
- After pulling schema changes: `pnpm db:push` then `pnpm exec prisma generate`.
- Turn on two-factor protection for the owner login.
- Have a lawyer review the Terms and Privacy pages before relying on them.

## Approvals (platform owner is the only authority)
- Three gates: new account (sign-up queue), shop go-live (`Store.shopApproval`), service use (`StoreService.approval`, plus `ServiceCatalog.requiresApproval`).
- Enforced in ONE place each: `getCurrentStore()` returns null for a shop that is not APPROVED (pages, APIs and checkout all close together); `getServiceSecrets()` reports a service as off unless approval is APPROVED, so a held or blocked service never runs even if the store ticked it.
- Every refusal needs a reason (5-300 chars, `reasonProblem`). The reason goes to the store owner (dashboard banner, service card, email or WhatsApp link) and is NEVER shown to shop customers.
- Decisions need `csmi.manage` and are audited (`csmi.shop.decide`, `csmi.service.decide`, `csmi.signup.*`) with the reason.
- Existing stores/services default to APPROVED so nothing live closes on upgrade.

## Plans and offers
- Private (tailor-made) plans: `Plan.isPublic=false` is excluded from the pricing page AND rejected by `startSignup`, so a visitor can never pick one by editing the form.
- Offer codes are validated twice (at sign-up for a clear message, and again inside the store-creation transaction). One use is claimed with a single atomic `UPDATE ... WHERE usedCount < maxUses`, so the last use cannot be taken twice. A code that stops applying never blocks the sign-up; the store just starts without the discount.
- The discount is its own negative invoice line on the plan fee only; one discounted period is used up per billed period (`discountPeriodsLeft`, decremented atomically). Add-ons are never discounted, and services the owner holds or blocks are not billed.

## Banners
- Text is plain text (React escapes it; `<` and `>` are refused). Links must be `https://` or a path on this site (`safeLink`), checked when saved AND again when drawn, so `javascript:` or `//evil.com` can never appear.
- Only users with `csmi.manage` can change banners; every change is audited. The single old "announcement" setting was replaced by banners.

## Public site content and clients
- Home-page text is stored as JSON and re-validated on read (`readSite`): bad or missing data falls back to the built-in wording. Text containing `<` or `>` is refused; React escapes everything else.
- Client logos and links must be `https://` (`httpsUrl`); logos load with `referrerPolicy="no-referrer"`, links open with `rel="noopener noreferrer nofollow"`. A client cannot be saved without confirming it agreed to be shown. The live-store counter is counted from the database, never typed in.

## Storefront and Contact page
- All storefront text is plain text (React escapes it) and `<`/`>` are refused on save. Images and links must be `https://` (or a path on the shop): `javascript:`, `data:` and `//host` are rejected when saved AND when read back (`readStorefront`), so a damaged record cannot inject anything.
- Colours are chosen from a fixed list and applied as CSS variables; the owner never writes CSS.
- Contact form: hidden honeypot field (bots get a fake success, nothing stored), 5 messages per 15 minutes per visitor address, 3 per hour per phone number, 100 per store per day, Pakistani mobile required, at most 2 links, 1000 characters. Messages are always read and deleted scoped to the signed-in store.
- A shop the platform owner has not approved shows only a neutral notice; the storefront shell never renders for it.

## Staff limit, team and POS lite
- The limit and the POS switch are read on the server for every add / switch-on / sale; hiding a menu entry is only tidiness. Only platform staff with `csmi.manage` can change them, and each change is audited (`csmi.store.entitlements`).
- Team changes need the owner-only `staff.manage` permission, only touch managers and staff of the caller's own store (never the owner, never another store), and are audited (`team.add/on/off/password`). Switching someone off or resetting their password signs them out everywhere.
- Counter sales need `pos.sell` plus the POS switch; prices, stock and totals are recomputed on the server, a retry key stops double sales, sales are rate-limited per user, and cancelling a sale needs `orders.cancel`. The store row is locked while the staff count is checked so limits cannot be beaten by double clicks.

## Measured quantities and variants
- Type, unit, minimum and step are read from the database on every save, order and sale, never from the browser; the unit of a measured product cannot be changed after creation (it would silently reprice stock).
- The server re-checks every quantity (minimum, whole steps, stock, store limit) and re-computes every line total; stock moves in whole base units under a guarded decrement, so overselling is impossible even with two simultaneous buyers.
- Option text is parsed with strict limits (3 options, 30 values, 100 combinations); generated SKUs use letters and digits only and are made unique per product.

## Fake-order check (cash on delivery)

- Runs on the server after checkout; the browser cannot skip or influence it. Held orders are refused by the courier booking and status functions themselves, not only hidden in the page.
- The only cross-store queries in the product live in `lib/fraud/network.ts` and return counts and statuses; no names, addresses, totals or items leave a store.
- The buyer's IP address is used once for the optional risk score and is not stored; only the score, a proxy flag and a country code are kept.
- The IPQualityScore key is the store's own, encrypted like every other service key, and never logged (the request URL contains it, so the URL is never logged either).
- An owner's approval of a held order is compare-and-set, written to the order's private history and the audit log.
