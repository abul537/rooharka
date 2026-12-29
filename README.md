# Baych Lala (repository: rooharka)

Multi-tenant e-commerce storefront + admin platform (Next.js 16, Prisma 7, Neon Postgres).

## Setup

1. Install Node 22+ and pnpm, then `pnpm install` (this also runs `prisma generate`).
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL` (pooled), `DIRECT_URL` (direct) (the address dropdowns use `DATABASE_URL` too; `ADDRESS_DATABASE_URL` is no longer needed) from the Neon **Connect** dialog. Never commit `.env`.
3. Create the platform tables (the existing `provinces` / `cities` / `localities` tables are reused as they are):
   ```bash
   pnpm db:push
   ```
   Read Prisma's prompt carefully. It should only list **new tables** being created.
4. Load the starter data (service catalogue, the MPPMHK store, checkout field settings, the Darwaish product with **placeholder prices**):
   ```bash
   pnpm db:seed
   ```
5. Run the site: `pnpm dev`, then open http://localhost:3000 and try `/checkout`.

## Useful commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm db:studio` | Browse the database in your browser |
| `pnpm db:push` | Sync the Prisma schema to the database (development) |
| `pnpm db:seed` | Insert starter data (safe to repeat) |
| `pnpm admin:reset-2fa you@example.com` | Switch off two-factor protection for a login whose phone AND recovery codes are lost |

## Project layout

- `prisma/schema.prisma`: the whole database design, grouped and commented
- `lib/db.ts`: the shared database client
- `lib/address-db.ts` + `app/api/pakistan/*`: province / city / locality endpoints used by the checkout (read-only)
- `app/checkout`, `app/product`, `components/`: the storefront

## Product page (`/product/[slug]`)

Everything on the page comes from the database, nothing is hard-coded:

| What | Where it lives |
| --- | --- |
| Name, subtitle, descriptions, SEO | `Product` |
| Sizes, prices, crossed-out price, stock, badge ("Most Popular") | `ProductVariant` |
| Images and video | `MediaAsset` + `ProductMedia` |
| Key benefits, ingredients, usage steps, tips, FAQ, custom tabs | `ProductSection` (`type` = how it is drawn, `tab` = where it appears) |
| Reviews (only approved ones are shown) | `Review` |
| Page switches: show/hide reviews, FAQ, trust badges, sticky bar, low-stock message, button label, badge and guarantee text | `ContentBlock` where `page = 'product'`, `key = 'settings'` |

Until the admin dashboard exists, edit these rows with `pnpm db:studio`. Changes appear on the live page within about a minute.

## Orders, payments and tracking

Flow: `/product/[slug]` → `/checkout?variant=…&qty=…` → `POST /api/orders` → `/checkout/success?code=…` → `/track`.

- **The server decides every price.** The browser only sends *which* size and *how many*; `lib/orders/create-order.ts` reads prices and stock from the database, checks the province > city > locality chain, subtracts stock atomically, and saves customer, order, items, payment and status history in one transaction. Sending the same request twice returns the same order.
- **Checkout fields** (show/hide, required/optional) come from the `CheckoutField` rows. First name, phone, province, city and locality are always required.
- **Payment policy** is `StoreSettings.paymentPolicy`: `COD_ONLY`, `DELIVERY_ADVANCE`, `FULL_ADVANCE` or `CUSTOMER_CHOICE`; for advances see `advanceAmountMode` / `advanceAmountValue`. Delivery price: `deliveryCharge` and `freeDeliveryOver`.
- **JazzCash / Easypaisa advance (manual)**: the customer sends the money to your wallet number and enters the Transaction ID; the order stays "waiting for payment" until you confirm it. Configure the wallets in `StoreSettings.extra`:
  ```json
  { "manualPayments": {
      "jazzcash":  { "accountTitle": "Your Name", "accountNumber": "03XXXXXXXXX" },
      "easypaisa": { "accountTitle": "Your Name", "accountNumber": "03XXXXXXXXX" } } }
  ```
  If a policy needs an advance and no wallet is configured, checkout says online payment is unavailable instead of skipping the rule.
- **Tracking** (`/track`): the customer enters the code from checkout (e.g. `MP-7K4Q-9XMD`) and, if `trackingRequiresPhoneLast4` is on, the last 4 phone digits. They see first name + last initial, city, items, status timeline and courier details, never the phone or street address. Lookups are rate limited and every failure gives the same message.
- Pricing / payment rules are in `lib/pricing.ts`; request rules are in `lib/orders/validate.ts`.

## Admin dashboard (`/admin`)

**Create the first admin** (after `pnpm db:push` and `pnpm db:seed`):

```bash
pnpm admin:create     # asks for store slug (mppmhk), email, name, role and a password (min 8 characters)
```

Run it again with the same email to reset a password (all of that person's sessions are signed out).

| Role | Can do |
|---|---|
| `STORE_OWNER`, `STORE_MANAGER` | everything: orders, payments, customers, products, settings |
| `STORE_STAFF` | view and update orders, view customers and products |

**Pages:** Overview (sales, new orders, pending payments, low stock), Orders (search, status, confirm advance payments, shipments, cancel with restock), Customers (history, notes, block a phone number), Products (add, edit, archive/delete, sizes, photos and videos, page sections, categories), Settings (store details, payment policy and JazzCash/EasyPaisa wallets, checkout fields, phone verification, couriers, photo storage, tracking, product-page switches).

**Security design:** passwords hashed with scrypt; random session token in an httpOnly cookie (only its hash is stored); 5 wrong passwords lock the account 15 minutes; every page and action checks the signed-in user's role and filters data by their own store; every change is written to the audit log; admin pages are `noindex` and never cached.

**Not built yet:** a QR code on the two-factor setup screen (the setup key is typed instead), automatic status for TCS and custom couriers (they have no API here: update those orders by hand).

**Tests:** `pnpm test` runs the pure business-rule tests (order status rules, payment policies, validation, settings, passwords). Database code is verified by running the app.

## Products, photos and the catalog

- **Admin > Products**: add unlimited products, edit every text, price and stock, add or remove sizes, reorder sections, archive or delete (a product that has orders can only be archived, so order history never breaks). The Categories page was removed from the dashboard in Nov 2026 (collections are used to group products); the “Shop category” field, the category filter and “Move to category” remain and use the categories already saved.
- **Photos and videos** go straight from the browser to the store owner's OWN Cloudinary account (Settings > Photos and videos). The server signs each upload, then checks Cloudinary's reply before saving it, so a customer-facing link can never be forged. A pasted https link also works.
- **Catalog**: `/shop` (search, categories, sorting, pages). Each product opens at `/product/[slug]`.

## Phone verification (OTP) to stop fake orders

Settings > **Phone verification**. The store owner switches it on; the platform pays nothing because messages go through the owner's own provider account (Twilio for SMS and WhatsApp, or any local SMS company with a web link).

Flow: Buy → `/verify` (enter number, receive code) → `/checkout` with that number locked → order.

- The gate **cannot be skipped**: `POST /api/orders` rejects any order whose phone is not covered by the signed, 30-minute "verified" cookie. One verification covers one order.
- It cannot be switched ON without a working provider; if the provider breaks later the dashboard shows a red warning and customers see "temporarily unavailable" (the store fails closed rather than letting fake orders through).
- Codes are stored only as keyed hashes. Wrong tries are counted atomically (parallel guessing cannot beat the limit). Limits: 1 code per minute and 5 per hour per number, 10 sends per IP per 10 minutes, and a daily message cap the owner sets to protect their balance.
- The owner can send themselves a test message before turning the gate on.

## Couriers

Settings > **Couriers**. The owner chooses which companies they use (TCS, Leopards, PostEx, Other), adds any local company (name plus an optional tracking link such as `https://trax.pk/t?n={tn}`), and picks a default.

- **Every courier works the same way:** book on the courier's own site, type the tracking number on the order. The customer sees the courier, the number and (for custom couriers with a link) a tracking link on `/track`.
- **One-click booking** exists for PostEx and Leopards after the owner connects their own merchant account (keys are encrypted with `APP_SECRET`). A parcel is recorded only if the courier returns a valid tracking number; any other reply becomes a readable message and nothing is changed.
- Adding another courier API later means one new adapter in `lib/couriers/adapters.ts`; nothing else changes.
- **Beta notice:** the PostEx and Leopards calls follow the merchant API as documented to merchants but could not be tried against a live merchant account when they were written. Use "Test connection", then book one real parcel and check it with the courier before relying on it.

## CSMI: the platform owner's dashboard (`/csmi`)

Your own view across ALL stores. It is separate from the store dashboards: a store owner can never open it, and your login cannot open a store dashboard.

**Create your login** (after `pnpm db:push`): `pnpm admin:create`, type `platform` as the store, then `owner` (full control) or `support` (can look, cannot change money or stores).

| Page | What it shows or does |
|---|---|
| Overview | Monthly recurring revenue (MRR), yearly, profit and margin, collected this month, unpaid and overdue, at-risk and trial money, stores by status, who needs attention, top stores. 7 / 30 / 90 day views |
| Stores | All stores with plan, monthly revenue, orders, sales, last order and health flags; filter and search. Add a store |
| Store page | Plan and agreed price, status (suspend with a reason), that store's profit, services and their errors, invoices |
| Billing | **Run billing** (safe to repeat), invoices, mark paid (bank / JazzCash / EasyPaisa / cash), cancel |
| Plans | Your plans and prices |
| Costs and profit | Your monthly running costs. Profit = MRR minus costs; a cost can belong to one store or be shared |
| Services | Every service, how many stores use it, how many are failing, and your add-on fee per store |
| Reports | One row per store, with CSV download |

**How the numbers are decided** (all in `lib/csmi/rules.ts`, unit-tested):
- MRR counts only stores that are **active with an active subscription**. Trials, past-due and suspended stores are shown separately, never inside MRR. A yearly plan counts as one twelfth per month. Add-on fees count for those stores too.
- Costs are monthly. A store's own costs hit that store; shared costs are split equally across live stores.
- A store needing attention: overdue invoice, failing integration (the owner's SMS, courier or photo account), no orders for 14 days, 30%+ cancelled or returned, open ticket, or active without a subscription.
- Run billing: moves finished periods on, creates exactly one invoice per store per period, marks unpaid invoices past due as overdue and the store as past due. It never suspends a store by itself. Past-due stores are not billed again until settled. It also runs by itself every day (see Scheduled jobs below); the button does the same work.
- Numbers come live from orders, so there is no nightly job to forget. Suspending a store closes its shop to customers within 30 seconds.

## Account security (both dashboards: "My security")

- **Two-factor protection (TOTP).** Any login can turn it on from **My security**: add the setup key to an authenticator app (Google/Microsoft Authenticator, Authy, 1Password), type the 6-digit code once to prove it works, and save the 8 one-time **recovery codes** (shown only once). From then on, signing in needs the password **and** a code. A used code cannot be replayed; five wrong codes lock the login for 15 minutes; turning it off or renewing recovery codes needs the password and a current code. The CSMI shows a reminder bar to the platform owner until it is on. Lost phone and recovery codes: run `pnpm admin:reset-2fa you@example.com` on a computer that can reach the database.
- **Change password.** Needs the current password, the same strength rules as account creation (12+ characters), and signs every other browser out.
- Secrets are encrypted with `APP_SECRET` (changing it makes saved two-factor keys unreadable: nobody with two-factor on could sign in until reset).

## Per-store web addresses

Each store can have up to 5 web addresses (CSMI, open a store, **Web addresses**). Flow: add `shop.example.pk`, point the domain's DNS at your hosting (the hosting company shows the exact record, and the domain must also be added there), use **Check** to see what it points to, then **Switch live**. The shop then opens that store for anyone visiting that address (`www.` is optional). An address that is off never opens a shop. A suspended store's address shows no shop. Addresses that match nothing (localhost, preview links) use `DEFAULT_STORE_SLUG`. Changes take effect within 30 seconds. The store's dashboard (`/admin`) works on any of the addresses.

**Store owners connect their own domain themselves** (dashboard, **Domain**; a Pro feature). They type `yourshop.pk`; the domain (and `www.`, sent on to it) is added to the Vercel project automatically, and the page shows the exact DNS records to create at their domain company (`A @ 76.76.21.21` and `CNAME www cname.vercel-dns.com` for a whole domain, one `CNAME` for a sub-address; Vercel's own advised values when it gives them, and a `_vercel` TXT record when the domain was used on another Vercel account). Opening the page checks every domain; when Vercel confirms the records, the domain goes live by itself and Vercel issues https. The owner can make one live domain the **main** one (used for links) and remove domains. Up to 5 per store; a domain typed by someone who never pointed it here stops blocking it after 72 hours. **Setup once:** CSMI, Services, "Store domains: hosting connection" (a Vercel access token for the team, the project ID and team ID; tested, then stored encrypted). Without it, owners still add domains and see the records, and you add each domain in Vercel by hand and switch it live on the store's CSMI page (also still possible as an override). Files: `lib/domains/connect-rules.ts` (rules), `lib/domains/vercel.ts` (Vercel API), `lib/domains/service.ts`, `app/admin/(panel)/domains/`.

## Scheduled jobs (billing and courier status)

Two jobs run by themselves. Both are web addresses the hosting scheduler calls; both refuse to run without the secret, so the internet can never trigger them.

| Job | Address | What it does | Default schedule (`vercel.json`) |
|---|---|---|---|
| Billing | `/api/cron/billing` | Same as CSMI "Run billing": one invoice per store per period, marks late invoices overdue | daily, 02:00 Pakistan time |
| Courier status | `/api/cron/courier-sync` | Asks PostEx / Leopards where in-flight parcels are (read-only) | daily, 10:00 Pakistan time |

**Set up once:** add `CRON_SECRET` (24+ random characters, `openssl rand -base64 32`) to the server's environment and redeploy. On Vercel the scheduler then sends it automatically. On other hosting (or for more frequent courier checks on a plan that allows it), call the address with the header `Authorization: Bearer <CRON_SECRET>` from any scheduler (for example cron-job.org). Courier checks can run as often as every 30 minutes; billing once a day is plenty.

**Safety:** a job never overlaps itself (a database lock: pressing the button while the schedule runs does nothing twice), one failing store or parcel never stops the rest, and every run is saved. CSMI Billing shows "Automatic billing: working / late / failed" and the latest run.

### Courier status updates
- For **PostEx and Leopards** parcels (booked here or typed in), the courier's news is saved on the parcel and the order page shows it. **Refresh from courier** on an order asks right now and shows exactly what the courier said.
- **Orders move by themselves only if the owner switches on** "Update my orders automatically from the courier" (Settings, Couriers; off by default). Then out for delivery / delivered / returned follow the courier. Delivered records the cash collected, exactly as pressing Delivered by hand. Cancelled or already finished orders are never touched, and a parcel status never goes backwards.
- Beta: the courier tracking formats are written from the couriers' merchant documentation and tested with sample replies, but only a real merchant account proves them. That is why orders do not move on their own until the owner has checked a few "Refresh from courier" results. TCS and custom couriers have no tracking API here: update those orders by hand.

## Public sign-up site (store owners join like on Shopify)

The platform's own address (`PLATFORM_HOST`, for example `rooharka.pk`) shows a public site instead of a shop: home page (features, why it fits Pakistan, FAQ), `/pricing` (your plans from CSMI), `/signup`, `/terms` and `/privacy`. On any store's address these pages do not exist (404). In development, with `PLATFORM_HOST` unset, open `/platform`.

**One address for the public site, another for each shop.** The platform's address and a shop can never share one address, because both need the home page `/`. So:
- `PLATFORM_HOST` = the public site and the dashboards (`/`, `/pricing`, `/signup`, `/terms`, `/privacy`, `/admin`, `/csmi`).
- `DEFAULT_STORE_HOST` = the first store's shop (for example `mppmhk.vercel.app`, added to the Vercel project under Settings, Domains). Any shop page opened on the platform address (`/shop`, `/product/...`, `/cart`, ...) is sent to the same page there, and the dashboard's Preview, "Live at" links and order-tracking messages use it.
- Every other store: its own domain (Web addresses in CSMI), or its free `store.<PLATFORM_HOST>` address. A `*.vercel.app` platform address cannot have free sub-addresses, so on Vercel's free address new stores need a domain of their own.
On your own computer (`pnpm dev`) everything stays on `localhost`: `/` is the shop and `/platform` the public site.

**Flow:** one card: store name, industry (21 choices, `lib/signup/industries.ts`), full name, email, password (8+ characters, the commonest leaked passwords refused), city (searchable, from the `cities` table), mobile after a fixed +92. The plan comes from the pricing page link (`/signup?plan=<id>&interval=yearly&offer=CODE`), else the "Most popular" plan; the store address is made from the store name automatically (`ali-fashion`, `ali-fashion-2`, ...). Pressing "Create my store" accepts the Terms (the version is saved with the request). A sign-up *request* is saved (password already hashed; no store or login exists yet). The person confirms their email by pressing a button on the emailed link; then the store, its settings, checkout form, free-trial subscription and owner login are created together in one step and they land in `/admin`. With "I approve every new store myself" on (or whenever email is not set up) the request waits in CSMI, **Sign-ups**, until you press Approve or Reject.

**Your controls (CSMI, Sign-ups):** the kill switch (sign-ups start CLOSED), approval, free-trial days, a daily sign-up cap, brand name, support email/WhatsApp, the sign-up page photo, an announcement bar, and the "how to pay" text store owners see. Plans (CSMI, Plans) hold the price, limits shown on the pricing page, a tagline and "Most popular". Plan limits are shown but **not enforced** by the platform yet.

**Lifecycle:** trial, then billing converts the subscription to paid and creates the first invoice; an unpaid invoice turns the store "past due" (never suspended automatically). Store owners see their plan, trial days left, invoices and how to pay under **Plan and billing**; a bar shows trial days left or overdue invoices.

**Set up:** `PLATFORM_HOST` (and a wildcard DNS record `*` to the same hosting so `store.rooharka.pk` works), `RESEND_API_KEY` + `MAIL_FROM` (optional: without them every sign-up needs your approval), then `pnpm db:push`, add a plan, open sign-ups. The Terms and Privacy pages are plain-language starting texts: have a lawyer review them. Security and error-handling rules: see `docs/SECURITY.md`.

## Running the platform from CSMI (approvals, plans, offers, banners, public site)
Everything below is controlled by you in `/csmi`; no code change or redeploy is needed.
- **Approvals** (`/csmi/approvals`): the one inbox for new accounts, shops waiting to go live to customers, and stores asking to use a service. "Not now" always needs a reason; the store owner is told by email, or you tap a ready WhatsApp message. Close a live shop or block a service from the store's own page. Turn on "new shops stay closed until I open them" in Sign-up settings, and "Needs my approval" per service on the Services page.
- **Plans** (`/csmi/plans`): prices, limits, included services, order on the pricing page. Untick "Show on pricing page" for a tailor-made plan for one client, then give it to the store from its page.
- **Offers** (`/csmi/offers`): discount codes (percent off the plan fee for the first N invoices, optional dates, plan and maximum uses). Share `/signup?offer=CODE`. The discount is its own line on the invoice.
- **Banners** (`/csmi/banners`): notices for visitors, store owners or both, between dates, in three styles.
- **Public site** (`/csmi/site`): headline, features (with icons), FAQ and which sections appear on the home page. **Clients** (`/csmi/clients`): the "Trusted by" logos and testimonials (show only businesses that agreed), plus an optional real store counter.
- After pulling these changes run `pnpm db:push` then `pnpm exec prisma generate` (new tables: Offer, Banner, ShowcaseClient; new fields on Store, StoreService, ServiceCatalog, Plan, Subscription, SignupRequest). Existing stores and services stay approved, so nothing live closes.

## The storefront (what your clients' customers see)
Every word and colour on a store's public site is controlled by its owner in the dashboard; nothing is shared between stores or hard-coded.
- **Storefront** (`/admin/storefront`): layout (modern many-product shop, or the **original single-product layout**, kept as a ready-made starting point), colour and heading style, logo, announcement bar, footer, social links, home page (headline, highlights, story, benefits, which sections show), questions, About text, Contact details and four policy pages. Changes show within 15 seconds.
- **Settings** still owns the store name, phone, WhatsApp, email, payments, delivery, tracking and the product page; the storefront reads them (header, footer, Contact page).
- **Pages**: Home `/`, Shop `/shop` (search, categories, sort, paging), Product `/product/<slug>` (breadcrumbs, gallery, sizes, reviews, related products), About `/about`, Contact `/contact` (message form), Track order `/track`, policies `/policies/<shipping|returns|privacy|terms>` (only linked when written), Checkout.
- **Messages** (`/admin/messages`): what customers send from the Contact page, with call, WhatsApp and email buttons and an unread count.
- Reviews on the home page are only real, approved customer reviews. There is no cart yet (one product per order), so the header has none.
- First store: `pnpm db:seed` gives it the original single-product (Darwaish) storefront if it has none; any store can load either starting point with one click.

## Staff limit and POS lite (decided by the platform owner)
**What it is for.** You (CSMI) decide, per plan and per store, how many people may sign in to a store's dashboard and whether the store gets a counter-sale screen. Stores can never change either.

- **Staff limit.** Counts active managers and staff; the owner is always free. Set it on the plan (Plans page, "Staff logins": empty = unlimited, 0 = owner only) and override it for one store on its page ("Staff limit and POS lite": empty = follow the plan, a number, or `unlimited`). A store with no plan gets a safe default of 2.
- **Team page** (`/admin/team`, owner only): add a person (name, email, role, starting password), switch them off (signed out at once), switch them on, reset their password. Adding or switching on checks the limit on the server under a lock on the store row, so two clicks can never take the last slot. If you lower a limit, nobody is removed; the store just cannot add more.
- **POS lite** (`/admin/pos`): tick "POS lite" on a plan, or set the store to Always on / Always off. It rings up a counter sale as an ordinary order (marked "counter"), already paid and delivered: stock is reduced safely, prices come from the database, an optional mobile number builds the customer's history (otherwise one "Walk-in customer" profile), payment is *recorded* (cash with change, card, JazzCash, EasyPaisa, bank transfer; nothing is charged from here). Includes a print receipt, today's takings per method, and "Cancel sale" (managers and owners): stock goes back and the sale is marked refunded.
- Code: `lib/entitlements/` (rules, service), `lib/team/`, `lib/pos/` (rules are pure and tested in `tests/entitlements.test.ts`).
- After pulling run `pnpm db:push` (adds `Store.staffLimit`, `Store.posMode`, `Order.source`, `Order.soldById`, payment methods CASH and CARD) and `pnpm exec prisma generate`. Existing plans do not include POS until you tick it (or set stores to Always on).

## Product types, variants and units
**What it is for.** A store owner chooses how each product is sold when creating it (the type cannot be changed later; existing products behave as "with variants" exactly as before).

- **Simple product**: one SKU counted in pieces, boxes, bags, packs... (whole numbers, own stock).
- **Product with variants**: the owner lists options (`Size: S, M, L` and `Colour: Red, Blue`, up to 3 options and 100 combinations). The system builds every combination as its own variant with its own SKU (like `TSHIRT-M-RED`), price and stock. Editing the options later only adds missing combinations, switches off removed ones and revives returned ones; nothing is deleted, so orders and stock history stay intact. Customers pick each option with buttons; combinations that are sold out are marked.
- **Measurable product**: sold by weight, volume or length. The unit table (`lib/units/registry.ts`) is the only place units live: g, kg, tola, seer, maund, mL, L, mm, cm, m, gaz; add a unit with one line. Stock and order quantities are stored as whole base units (grams, millilitres, millimetres) so stock never drifts; the price is per selling unit (Rs. 850 per kg) and the line is rounded to a whole rupee. The owner sets a smallest order and an order step (for example 0.5 kg and 0.25 kg); customers use +/- or type an amount, and the server enforces the same rule on every order and counter sale.
- Orders keep a snapshot of the unit (`OrderItem.unitCode`), so receipts, tracking, the admin order page and courier summaries read "1.5 kg" or "3 boxes". POS lite supports all three types.
- Code: `lib/units/` (registry, quantity rules), `lib/variants/rules.ts`, `lib/admin/product-rules.ts`; tests in `tests/units.test.ts` and `tests/product-types.test.ts`.
- After pulling run `pnpm db:push` (adds `Product.type/optionGroups/unitCode/qtyMin/qtyStep`, `ProductVariant.optionValues`, `OrderItem.unitCode`) and `pnpm exec prisma generate`.

## Courier layer (PostEx)

One contract for every courier: `lib/couriers/contract.ts` (the `CourierAdapter` interface, the one status vocabulary), `factory.ts` (name -> adapter), `vault.ts` (encrypted tokens), `webhook.ts` (the router), `idempotent.ts` (book at most once).

- **Only `lib/couriers/postex.ts` knows PostEx** (endpoints, fields, status words). Order code never imports it.
- **Add a courier:** one adapter file + one `case` in `factory.ts` + one 3-line route in `app/api/webhooks/<courier>/[tenantId]/route.ts`. No order code or database change.
- **Vault:** table `tenant_courier_credentials`. Token is AES-256-GCM encrypted (key = `APP_SECRET` env var), bound to its store and courier, decrypted only inside `withCredentials` for one call; never logged, never returned.
- **Connect:** Settings > PostEx. Paste token > Connect. A harmless read-only call proves it, only then is it saved.
- **Automatic booking:** every new online order (and every confirmed advance payment) is booked after checkout answers the customer. The order number is the idempotency key. A claim row is written under an order row lock BEFORE the courier is called; a timeout leaves the claim, so a retry never books twice (the owner is told to check PostEx and use "Add shipment"). The daily job retries orders that were missed.
- **Webhook:** `/api/webhooks/postex/<storeId>?key=<store key>` (the owner sees the link in Settings). Key is derived per store+courier; only that store's parcels are looked up. Statuses are saved as `label_created, picked_up, in_transit, out_for_delivery, delivered, exception` (stored as the existing `ShipmentStatus` values); PostEx wording is never stored.
- **Before launch:** confirm the PostEx field names (cancel call, webhook body, webhook authentication) against PostEx's official docs/sandbox, then test with one real merchant token, real orders and real webhooks. This cannot be done without a PostEx merchant account.

## Product admin (Shopify-style)

- **List** (`/admin/products`): search (name, SKU, barcode, vendor, tag), status tabs with counts, low-stock / sold-out filters, category and type filters, sorting, 25 per page, bulk actions (activate, draft, archive, feature, move to category, add/remove tags, delete) and **Export (CSV)**. Filters live in the address, so a filtered list can be bookmarked.
- **Editor** (`/admin/products/[id]`): two columns. Left: media, details, one **variants grid** (price, crossed-out price, cost with profit and margin, stock, SKU, barcode, weight, track stock, on sale), search-engine preview with editable page address. Right: status, organisation (category, vendor, tags), how it is sold.
- **Duplicate**: `duplicateProduct` copies the product with every connection: variants (new SKUs), media links (same files), page sections, category, vendor, tags, options, unit, SEO. Not copied: reviews, orders, barcodes; stock only if ticked. The copy is a draft.
- New columns: `Product.vendor`, `Product.tags`, `ProductVariant.costPrice`, `ProductVariant.barcode` (run `pnpm db:push`). Cost is never selected by storefront queries.
- Rules are pure and tested in `lib/admin/product-extras.ts` (`tests/product-extras.test.ts`). The CSV export defuses cells starting with `= + - @` so a product name can never run as a spreadsheet formula.

## Product module (MVP brief, Nov 2026)

How the brief maps onto this codebase: `title` = `Product.name`, `handle` = `Product.slug`, `tenant_id` = `storeId`. Money stays `Decimal(12,2)` (exact, never a float). Price, SKU, stock and weight live on `ProductVariant` (a simple product has exactly one).

- **Fields:** product type, vendor, tags, Google category (`taxonomyId` + `taxonomyPath`), taxable, physical product, weight unit (kg/g/lb, stored in grams), origin country, HS code; per variant: cost (private), barcode, `allowBackorder`, `imageId`, `storeId`.
- **Rules** (`lib/admin/product-mvp.ts`, tested): crossed-out price must be higher than the price; page address unique per store with a suggested free one; **SKU unique per store** (`@@unique([storeId, sku])` plus a readable check); 2 options and 100 variants in the UI (schema allows 3).
- **Rich text:** `components/admin/RichTextEditor.tsx`. The server rebuilds the HTML from an allow-list (`sanitizeHtml`) before saving and again before showing. Old plain-text descriptions still display.
- **AI description:** `lib/ai/describe.ts`. Uses the store's own Anthropic key (Settings > AI writing assistant) or the platform's `ANTHROPIC_API_KEY`; model from `AI_MODEL`. 10 per store per hour, counted in `AiUsage` under a row lock; every request is logged.
- **Google taxonomy:** `lib/taxonomy/`. Read-only; fetched from Google and kept in memory for a day; only the id from the form is trusted.
- **Media:** same Cloudinary pipeline. Drag-and-drop order (`reorderMedia`); the first photo is the main picture. Video size per plan (`Plan.limits.videoMb`, default 20 MB, set in CSMI > Plans), checked on the server.
- **Variants table:** `components/admin/VariantGrid.tsx`, windowed above 16 rows (`lib/admin/window.ts`), "set for all" boxes, photo per variant (shown in the shop gallery when picked).
- **Collections:** manual only. `/admin/collections`, shop page `/collections/<handle>`.
- **Backorder:** `stockLimited()` in `lib/units/quantity.ts` is the one rule used by checkout, POS and the shop.
- **Tenant isolation:** `tests/tenant-isolation.test.ts` reviews every query in the product, collection and courier code for a store filter.

After pulling: `pnpm db:push`, `pnpm exec prisma generate`, then once `pnpm exec tsx scripts/backfill-variant-store.ts` (gives old variants their store so the store-wide SKU rule covers them).

## Preview store

The eye button in the dashboard ("Preview store", and "Preview it in your shop" on a draft product) opens the shop as the owner sees it: draft products included, and even before the shop is approved.

1. `/admin/preview?path=...` (signed-in staff only) makes a **one-minute link token** for this store and this person at the moment of the click and sends the browser to the shop's own address.
2. `/api/preview?secret=...&slug=...` checks the token, checks that the shop at this address IS the token's store and that the person is still an active member, switches on Next.js draft mode, and sets a signed one-hour **session pass** cookie (`rk_preview`). Cookies are `SameSite=None; Secure` on https.
3. Shop data (`lib/data/catalog.ts`, `lib/data/product.ts`) asks `isPreviewFor(storeId)` and uses `visibleStatuses()`: live only for customers, live + draft in preview, never archived. The preview catalogue is never put in the shared 15-second memory.
4. `PreviewBanner` (bottom bar) with **Exit preview** -> `/api/disable-preview`.

Why not draft mode alone: its cookie has the same value for every store on the platform, so it cannot tell one store's owner from another's. Drafts show only with draft mode AND a valid pass for the store being viewed. Orders and phone codes are refused in preview. Rules and tests: `lib/preview/rules.ts`, `tests/preview.test.ts`. No database change.

Note: pages still send `X-Frame-Options: DENY` (anti-clickjacking), so the preview opens in a new tab, not inside a frame.

## Dashboard: Overview, Orders hub, POS (Nov 2026)

All three read and write the same tables (`Order`, `OrderItem`, `Payment`, `ProductVariant`, `Customer`), so a sale made anywhere shows everywhere.

- **Overview** (`/admin`, `lib/admin/stats.ts`, rules in `lib/admin/insights.ts`): period tabs (today, 7, 30, 90 days); sales, orders, average order value and conversion rate, each with the change against the equally long period before; sales-by-day chart (plain SVG, with a table alternative); visitors on the shop in the last 5 minutes; a to-do list; best sellers; low stock. The numbers are remembered for 20 seconds per store.
- **Visitors** (`VisitorDay`, `lib/visits.ts`, `/api/visit`, `components/shop/VisitBeacon.tsx`): counted in our own database. No cookie, nothing personal: a visitor is a keyed hash of store + day + IP + browser. Crawlers and the owner's preview are not counted. Rows older than 120 days are deleted by the daily job. Conversion = online orders per 100 visitors.
- **Orders** (`/admin/orders`, rules in `lib/admin/order-list.ts`): filters for status (with counts), payment, online/counter, date shortcut or exact dates; bulk actions (confirm, packed, shipped, delivered and paid) sent in groups of 5 with a progress bar and a per-order reason for anything refused; each order goes through the same `changeOrderStatus` as its own page. **Packing slips**: `/admin/orders/slips?ids=...`, one per printed page.
- **POS**: scan a barcode (the scanner's Enter adds the item), split payment (up to two other ways of paying plus the main one; one `Payment` row each), takings per method from the payments.
- **Staying current**: `components/admin/AutoRefresh.tsx` re-reads the page every 30 seconds while the tab is in front (paused during a bulk run).

Run `pnpm db:push` and `pnpm exec prisma generate` (new table `VisitorDay`).

## Theme engine (Nov 2026)

The shop's home page is no longer written in code: it is drawn from the store's **theme**.

- **Words:** a *theme* is a named design (one live, others drafts). A *template* lists the *sections* of one kind of page (today: `home`). A section may hold *blocks* (one highlight, one question).
- **Section library:** `lib/theme/schema.ts`. Each section type describes its own settings (text, textarea, image, link, select, tick box, collection) and blocks. The editor builds its forms from that description. `readTemplate` (never fails, drops what it does not understand) is used when drawing; `parseTemplate` (first problem in plain words) when saving.
- **Components:** `components/sections/registry.tsx` holds one server component per section and the registry `SECTION_COMPONENTS` (type -> component). A test checks that the library and the registry match.
- **To add a section:** describe it in `SECTIONS`, write its component, add it to `SECTION_COMPONENTS`. No editor or database change.
- **Storage:** `ShopTheme` (name, live flag, settings JSON) and `ShopThemeTemplate` (theme, page type, sections JSON). (The older, unused `Theme` and `StoreTheme` models are left as they are.) Sections live inside the template's JSON, as in Shopify, not in a table of their own.
- **Branding:** `lib/theme/settings.ts`. A ready palette or the owner's own colour (six shades are made from it; colours too light for white button text are refused), and the heading font, sent to the shop as CSS variables.
- **Old shops:** `templateFromLegacy` turns the old Storefront settings into the same sections in the same order. A store without a saved theme is drawn that way; opening the editor saves it once as the live theme "My theme".
- **Editor:** `/admin/storefront` (`components/admin/ThemeEditor.tsx`): add, drag or arrow to reorder, hide, remove; settings and blocks on the right; themes list with Preview, Publish, Delete, and "Add theme" from three ready designs or a copy.
- **Draft preview:** `/admin/preview?theme=<id>` shows one of the store's own draft themes inside the owner's preview only (`rk_preview_theme` cookie, checked against the store).
- **Not in a theme:** header, footer, Contact and policies ("Header, footer and pages" tab), because every theme shares them.

Run `pnpm db:push` and `pnpm exec prisma generate` (new tables `ShopTheme`, `ShopThemeTemplate`).

### Theme engine v2: ten sections, variants and guard rails (Nov 2026)

One engine, ten section types, each with a few layouts ("variants"). Home **and About** are templates on it; About has no page code of its own.

| Section | Layouts |
| --- | --- |
| Hero | picture right / left, full width, video background, up to 3 slides, centred |
| Featured products | 4 columns, 3 columns, row to swipe |
| Category grid | 4 / 3 / 2 columns |
| Gallery | 2 / 3 / 4 columns, masonry, row to swipe |
| Story | picture beside text, text over picture, centred, timeline |
| Video showcase | one, side by side, row to swipe |
| Testimonials | cards, row to swipe, one large quote (real approved reviews only) |
| Banner | strip, picture beside text |
| Newsletter / call to action | centred, picture beside; optional email sign-up |
| FAQ | one column, two columns |

Highlights, Benefits and Collections remain as "classic" sections so existing shops lose nothing. Sections saved as the old "picture with text" / "text" types are read as Story.

- **Limits (enforced when saving, in `lib/theme/schema.ts`):** picture shapes are presets only (1:1, 4:5, 16:9, 3:1, 21:9), never pixels; gallery 30 pictures (8 shown, the rest behind "Show all"); timeline 6 steps; hero 3 slides; 2 videos per video section and 3 video sections per page.
- **Focal point:** stored as `"x,y"` (0 to 100 each); the owner drags a dot (`components/admin/FocalPicker.tsx`); drawn as `object-position`.
- **Videos:** only files uploaded through the picker may be used. The server asks Cloudinary for the real length and size (`lib/theme/media.ts`): more than 15 seconds or 10 MB is refused and the file deleted. `saveTemplates` refuses any video address that has not passed (`MediaAsset.durationSec`). Nothing autoplays except the muted hero background, desktop only, `preload="metadata"`; phones get the picture.
- **Loading:** only the first section's first picture is eager; everything else is lazy. Rows to swipe are CSS scroll-snap, no script.
- **Media picker:** `components/admin/MediaPicker.tsx`: upload to the store's own Cloudinary, pick from the store's library (product photos included), or paste a picture address.
- **Editor:** split screen: section list (drag, arrows, hide, add) | live preview drawn by the real section components from unsaved state (click a section to edit; the chosen one is outlined) | settings built from the section's description. Home / About switch, colour, font, corners, Save, Publish and the eye (draft preview on a real page). Tips appear when the top of the page is heavy (about 2 MB) or a gallery is long (`pageWarnings`).
- **Starter designs:** Minimal, Editorial, Bold (and Spotlight, the original single-product look): JSON templates in `lib/theme/presets.ts`, not separate themes.
- **Newsletter:** `POST /api/newsletter` (rate limited, per store) fills `NewsletterSubscriber`; the list is under Messages, "Newsletter subscribers".
- **Deliberately not built:** custom CSS/HTML, blocks inside blocks, app blocks, pixel sizes, autoplay video on phones, unlimited media.

Run `pnpm db:push` and `pnpm exec prisma generate` (new table `NewsletterSubscriber`, new column `MediaAsset.durationSec`).

### Fix: product and collection page designs were not saved (Nov 2026)

- **Cause:** `saveThemeAction` passed only `home` and `about` to `saveTemplates`; it was written before the product and collection templates existed and was not extended with them. The editor sent all four pages; the server silently dropped two. The editor still said "Saved".
- **Fix:** the action now saves every kind of page in `TEMPLATE_TYPES` by its own name (no page is named by hand). The editor sends only the pages that changed (marked with a dot on their tab), and the answer names them ("Saved: Product page.").
- **Isolation:** each page is written to the row of its own kind and checked against that kind's rules, so a page sent under another page's name is refused.
- **Immediate effect:** the live theme and the shop's header/footer content are now in the store cache, which every save clears, and the whole shop is revalidated (not only `/` and `/about`).
- **Naming:** Settings, "Product page" is now "Product page options" (switches); the layout lives in Storefront, "Product page".
- **Tests:** `tests/theme.test.ts` (static guards), plus an end-to-end run of the real action against an in-memory database and a real-browser run of the editor.

### Speed: caching, pictures, per-shop limits and real measurements (Nov 2026)

Performance is treated as a feature with tests (`tests/cache.test.ts`, `tests/performance.test.ts`).

- **Store cache** (`lib/cache.ts`): the catalogue (1 min), product pages, collections and home reviews (5 min) are remembered per store, so most page views make no database trip. Two layers: each server's memory (always), and optional shared Redis (Upstash over HTTPS; set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`). Every key is `t:<storeId>:…`, built in one function. A failure of Redis falls back to the database and pauses Redis for 30 seconds.
- **Invalidation:** `audit()` (called by every dashboard change) clears that store's cache, and so does every new order (stock changed). With Redis this raises the store's version number, so all servers drop the old entries within 10 seconds. Previews are never cached.
- **Pictures** (`components/media/MediaImage.tsx`): one component for every shop photo. Offers six sizes through Cloudinary (`srcset`, AVIF/WebP via `f_auto`, never enlarged), lazy-loads everything except the page's first picture, which is preloaded with high priority. No script is sent for images.
- **Light uploads** (`lib/media/shrink.ts`): photos are scaled to at most 2000 px and re-encoded as WebP in the owner's browser before upload (a 1.6 MB test photo became 0.29 MB). Anything it cannot improve is uploaded unchanged.
- **Per-shop ceilings** (`storeLimit` in `lib/rate-limit.ts`): orders 300/min, visit pings 3000/min, speed reports 600/min, newsletter 60/min, catalogue export 6/min, so one shop cannot exhaust what all shops share.
- **Measured speed:** one page load in four reports LCP, TTFB and CLS from the visitor's browser (`lib/speed-client.ts` → `POST /api/speed` → `SpeedDay`). The owner's Overview shows "Shop speed, last 7 days" judged by Google's rule (fast = 75% of visits within 2.5 s).
- **Server-first:** storefront pages are server components; the list of client components is fixed by a test, so adding one is a deliberate decision.
- **Not done, on purpose:** one database per store (the platform's cross-store features and single schema depend on one database; the cache and ceilings address the same risk), and true static regeneration (pages are resolved by host name at request time; see docs).

Run `pnpm db:push` and `pnpm exec prisma generate` (new table `SpeedDay`).

### Fake-order check: automatic verification of cash-on-delivery orders (Nov 2026)

Every online cash-on-delivery order is scored within seconds of checkout, with no code sent to the customer. Code in `lib/fraud/`, tests in `tests/fraud.test.ts`.

| Step | What | Where |
| --- | --- | --- |
| 1 | **Phone**: a real Pakistani mobile number, a live network code, not a made-up pattern (0300-0000000, 0300-1234567). No outside service. | `phoneProblem` in `rules.ts` |
| 2 | **Trust network**: this number's delivered and returned parcels and block-list entries across EVERY store on the platform give a label: trusted / neutral / risky (`Order.fraudRiskLabel`). Counts only; a store never learns which other shop. | `network.ts`, `networkLabel` |
| 3 | **IP risk score** (optional): for orders above the store's limit (default Rs. 5,000), through the store's OWN IPQualityScore account (`ipqs` service). Stores `riskScore` and `recommendedAction`. | `ip-risk.ts` |
| 4 | **Speed and history**: more than N cash-on-delivery orders from one phone in 24 hours across the platform; a refused parcel before; the same address returning parcels under another number; a first-time buyer ordering more than 3 times the store's average first order. | `summariseHistory`, `network.ts` |
| 5 | **One decision** (`Order.verificationStatus`): CLEAR, REVIEW or BLOCK, with reasons in plain words. | `decide` |

- **When:** `app/api/orders/route.ts` runs the check after the customer has their answer, then the courier booking. Prepaid orders and counter sales are not checked.
- **What a hold does:** REVIEW and BLOCK orders are not booked with a courier (automatic, retry job or button) and cannot be confirmed, packed or shipped (`isHeld` in `lib/couriers/booking.ts` and `lib/admin/orders.ts`) until the owner presses "I checked it: approve" or cancels. A BLOCK also emails the owner (at most 5 an hour per store, when platform email is set up).
- **Merchant view:** a card on the order page (badge, reasons, approve, check again, "Ask the buyer to confirm on WhatsApp"), a badge and a "Fake-order check" filter on Orders, a banner counting held orders, and the hold shown on Order tracking.
- **Settings:** Settings, Checkout and orders, "Fake-order check" (on/off, orders per day, first-order multiple, IP check value). IPQualityScore key under Connected services. Stored in `StoreSettings.extra.fraud`.
- **Partner networks:** SafeShip Pakistan and Munshi Trust Network publish no API for outside platforms (WooCommerce plugin / Shopify app only), so none is connected; `PartnerNetwork` in `network.ts` is the place to add one.
- **Failure rules:** any part that cannot answer means "no signal", never an error for the customer; an unchecked order is simply not held.

Run `pnpm db:push` and `pnpm exec prisma generate` (new columns on `Order`, two enums, two indexes).

### Order tracking page (Nov 2026)

`/admin/order-tracking` (menu: "Order tracking", for everyone who may see orders) is the owner's side of the customer's `/track` page.

- Orders are grouped by step (Placed, Confirmed, Packed, Shipped, Out for delivery; then Delivered, Returned, Cancelled) with a count on each; within a step the order that has waited longest is first, and one that has waited too long is flagged (`LATE_AFTER_HOURS`).
- Each order shows **what the customer sees** (step and latest note) and buttons for its allowed next steps, with an optional **note for the customer** (ready-made suggestions per step). "Send note only" posts a message without changing the step (`addCustomerUpdate`).
- Every change goes through the same `changeOrderStatus` as the order page and the bulk bar (allowed steps, unconfirmed advance check, two-people protection, audit line). Cancelling stays on the order's own page because it restocks and may need a refund.
- "Tell the customer on WhatsApp" opens the owner's own WhatsApp with the message written (`wa.me`, no paid service; nothing is sent until the owner presses send).
- A search box finds an order by number, tracking code, name or phone. A warning appears if customer tracking is switched off in Settings.
- Rules in `lib/admin/order-tracking.ts`, tests in `tests/order-tracking.test.ts`. No database change.

### Settings page, organised (Nov 2026)

`/admin/settings` shows one group at a time, chosen from a list on the left (`?tab=` in the address; groups are defined in `lib/admin/settings-tabs.ts`): **Store details**, **Payments and delivery**, **Checkout and orders** (order form, phone verification, tracking), **Couriers** (PostEx, courier list), **Product page**, **Connected services** (Cloudinary, AI). Only the open group's data is loaded. Long forms are split into titled parts (`Group` in `components/admin/ui.tsx`). No setting, action or database field changed; only where things sit.

### Product and collection pages on the theme engine (Nov 2026)

The theme now has four templates: `home`, `about`, `product`, `collection`. One product template designs **every** product page; one collection template every collection page.

- **Page-only sections** (`only` in `lib/theme/schema.ts`): *Product photos and buy box* (`product-main`: photos left / right / on top, photo shape, background, path, sticky photos), *Description and details* (`product-info`: tabs / fold-out list / one after another, reviews on or off), *Product questions* (`product-faq`), *You may also like* (`related-products`: 4 or 3 columns or a row to swipe, how many), and *Collection heading and products* (`collection-main`: heading centred / left / compact, 4 / 3 / 2 columns, background, path, product count).
- **Required sections:** `product-main` and `collection-main` cannot be removed or hidden. Saving without one is refused; a stored page that lost it gets it back when read, so a product page always shows its product.
- **Everything else is free:** reorder the page's own sections, hide the optional ones, and add any general section (banner, story, gallery, FAQ, video, featured products…) above, between or below.
- **Unchanged for existing shops:** a theme that has no saved product or collection template is drawn from `DEFAULT_PAGES`, the same parts in the same order as before. No database change.
- **What stays per product:** name, photos, price, options, description, questions and reviews come from the product; the switches under Settings (reviews, questions, trust badges, sticky order bar, button text) still apply.
- **Drawing:** `app/(shop)/product/[slug]/page.tsx` and `app/(shop)/collections/[handle]/page.tsx` pass the product / collection to `RenderSections` (`ownHeading`: the product or collection name is the page's h1, so other sections use h2). Search-engine data (JSON-LD, canonical address) is unchanged.
- **Editor:** "Product page" and "Collection page" tabs. The live preview shows one of the store's own products and collections (`loadSamples`, limited to the admin's store); the eye opens that real page with the draft theme.

## Launch additions (Nov 2026): what was added and what each part is for

Every item below is tested by `pnpm test` (rules) and, where a page is involved, by a render check. After pulling:
`pnpm db:push`, `pnpm exec prisma generate`, restart.

| Part | Where the owner finds it | What it is for | Main files |
| --- | --- | --- | --- |
| Shopping cart | Shop: cart icon, `/cart` | Several products in one order. Kept in the customer's browser; prices and stock always come from the server. | `lib/cart.ts`, `app/(shop)/cart`, `app/api/cart` |
| Discount codes | Dashboard: Discount codes | Percent or fixed amount off, with a minimum order, a date range and a usage limit. The limit is enforced inside the order's own database transaction, so a code can never be used more often than allowed. | `lib/discounts.ts`, `lib/discounts-data.ts`, `app/api/discount` |
| Reviews | Product page form; Dashboard: Reviews | Customers write a review; nothing shows until the owner approves it. A delivered order's tracking code marks it "verified buyer". | `lib/reviews.ts`, `app/api/reviews` |
| Messages to customers | Settings, Checkout and orders | Email or SMS when an order is confirmed, shipped, delivered or cancelled, and an email to the owner for each new order. Never sent twice for the same step. | `lib/notify/*` |
| Unfinished checkouts | Dashboard: Unfinished checkouts | People who typed name and phone but did not order, with a ready WhatsApp message. | `lib/leads.ts`, `app/api/checkout/lead` |
| Advertising pixels | Settings, Connected services | Meta, TikTok and Google Analytics ids; the shop reports views, add to cart, checkout and purchases. Ids are checked strictly before they are written into a page. | `lib/pixels.ts` |
| Product import | Products, Import (CSV) | Change many prices or stock numbers, or add many products, from a spreadsheet. Shows what the file would do first; new products are drafts; nothing is deleted. | `lib/admin/product-import.ts`, `lib/admin/product-import-run.ts` |
| Stock history | Product page in the dashboard | Every change of stock with its reason (order, cancel, counter sale, by hand, import, return). Written in the same transaction as the change. | `lib/stock-log.ts` |
| Returns and refunds | Dashboard: Returns; customer: tracking page | Customer asks, owner approves or refuses, items are received (optionally back into stock), refund is recorded. A refund can never be more than the customer paid, across all returns of the order. The owner sends the money; the platform only records it. Off until switched on under Returns, "Return policy". | `lib/returns.ts`, `lib/returns-data.ts`, `app/api/returns` |
| Shop categories | Dashboard: Collections | Create, rename and delete the categories used by the shop's filter. | `app/admin/(panel)/collections` |
| Design per product | Storefront: "Product page, design B / C"; Products, a product, "Page design" | Two extra product page layouts per theme for special products. | `lib/theme/schema.ts` (`pageKind`, `productTemplate`) |
| Urdu | Settings, Store details, "Shop language" | Right-to-left shop with Urdu for the menu, product cards, cart, buy buttons and order summary. The checkout form steps, tracking page and policies still show English (a sentence without Urdu falls back to English automatically; add one line to `UR` in `lib/i18n.ts` per sentence). | `lib/i18n.ts`, `components/shop/Lang.tsx` |
| Sharing previews, sitemap, robots | automatic | The title, text and picture shown when a link is shared on WhatsApp or Facebook; a sitemap per shop for Google. | `lib/seo.ts`, `app/sitemap.ts`, `app/robots.ts` |
| Error and loading pages | automatic | A friendly "not found", "something went wrong" and loading state in the shop's own look. | `app/(shop)/{not-found,error,loading}.tsx` |
| Help (support tickets) | Dashboard: Help; CSMI: Support | Store owners write to the platform owner and get answers in one thread. | `lib/support.ts` |
| Error monitoring | CSMI: Errors | Server and browser errors, grouped, with counts, without customer data. | `lib/errors/*`, `instrumentation.ts` |
| Checks on every push (CI) | GitHub, Actions tab | Schema valid, types, all tests, build, bundle-size budget. | `.github/workflows/ci.yml`, `scripts/bundle-budget.mjs` |
| Security headers | automatic | HSTS in production and a content security policy that blocks framing and foreign form targets. | `next.config.ts` |
| Migrations and backups | `docs/OPERATIONS.md` | Versioned database changes and a backup routine. | `docs/OPERATIONS.md` |

### Not done on purpose: fully static shop pages (ISR)
Making shop pages static per shop means moving every shop page under a host-based route and removing every
`headers()` read. That touches the routing of every shop at once and cannot be verified without a real build and
a real domain. It was held back before launch; the data caching in `lib/cache.ts` already removes most database
work per visit. Do it after launch on a branch, with the build running in CI.

### Not verified against live services
The code paths to Neon, Cloudinary, Upstash, IPQualityScore, PostEx, the SMS provider and Resend have unit and
render tests only. The bundle-size limits in `lib/bundle-budget.ts` are first estimates: set them from the first
real build. The CI workflow has not run yet.

## Plans: Basic and Pro (Nov 2026)

**One list decides everything:** `lib/plans/catalog.ts`. The pricing page, sign-up, CSMI, the dashboard and the
server checks all read it.

| | Basic | Pro |
| --- | --- | --- |
| Price (starting point, change in CSMI) | Rs. 2,999 / month, Rs. 29,990 / year | Rs. 6,999 / month, Rs. 69,990 / year |
| Products | up to 100 | unlimited |
| Orders, commission | unlimited, none | unlimited, none |
| Staff logins (besides the owner) | 1 | 5 |
| Product videos | 20 MB | 50 MB |
| The essentials (`INCLUDED_IN_ALL`) | ✓ | ✓ |
| 13 Pro features (`PRO_FEATURES`) | – | ✓ |

**Pro features**, each refused on the server when the store does not have it: automatic fake-order check,
unfinished checkouts, discount codes, ad pixels, SMS/WhatsApp order updates, automatic courier booking, returns,
POS lite, AI descriptions, spreadsheet import, special product page designs, own web address, priority support.

**Who gets what** (`resolveFeatures`): the platform owner's own switch for that store (CSMI, store page, "Plan
features") always wins; then the free trial (every Pro feature on); then the plan. A store with no plan at all
(made by hand before plans existed) keeps everything, as before. Answers are cached 30 seconds per store; a CSMI
change to a store clears its cache at once.

**Moving down never deletes anything.** Features beyond the plan switch off and come back on upgrade. Open returns
can still be finished; existing discount codes simply stop being accepted; products above the limit stay in the
shop, but no new ones can be added.

**Where:**
- CSMI → Plans → "Set up Basic and Pro". `pnpm db:seed` also creates them when missing, and never overwrites your changes.
- CSMI → a store → "Plan features": per-store on/off for each feature.
- Dashboard → Plan and billing: comparison table and "Switch to …". The request arrives in CSMI → Support; you change the plan on the store's page.
- Pricing page: plan cards, the comparison table, and "Why Pro pays for itself" (computed from the two prices and an estimated Rs. 350 per refused parcel).
