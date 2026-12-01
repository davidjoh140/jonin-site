# Jonin Club checkout: Stripe setup (plan v2 Phase 4)

Chosen by David on 2026-11-29. Everything runs in Stripe **test mode** first; nothing is charged until the live keys go in.

## How it works
1. A signed-in member presses **Join** on jonin.cards/club. `club-checkout` opens Stripe's hosted checkout page.
2. Stripe tells `stripe-webhook` about the subscription. That updates the member's row in `memberships`
   (via `stripe_apply_subscription()` in `db/050_stripe_club.sql`), and the Discord role sync gives or removes the Club role.
3. Members change plan, update their card, see receipts or cancel through **Manage your Jonin Club** (`club-portal`, Stripe's customer portal).

Founders (free forever) are never touched. Members with earned free time get a trial that ends on the same date,
so their first charge waits until the free time is over.

## David's steps
1. **Create the Stripe account** at stripe.com with david@jonin.cards. Test mode works before the bank and tax details are finished.
2. **Products** (Test mode → Product catalog → Add product): "Jonin Club", two recurring prices: **$9.99 monthly** and **$89 yearly**.
   Copy both `price_...` ids.
3. **Customer portal** (Settings → Billing → Customer portal): turn on cancel, update payment method, invoice history,
   and switching between the two prices.
4. **Webhook** (Developers → Webhooks → Add endpoint):
   `https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/stripe-webhook`
   Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copy the signing secret (`whsec_...`).
5. Send Claude (or add as Supabase Edge Function secrets yourself): `STRIPE_SECRET_KEY` (test `sk_test_...`),
   `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTH`, `STRIPE_PRICE_YEAR`.

## Claude's steps once those exist
- Done 2026-11-29: 050 applied, functions deployed. Sandbox product prod_VifR8kgremAQgP, prices price_1UhE6m… (month) and price_1UhE6t… (year), portal bpc_1UhE74…, webhook we_1UhE7A….
- Test with card 4242 4242 4242 4242 on jonin.cards/club/?checkout=test: join monthly, join yearly, cancel, failed card
  (4000 0000 0000 0341), a member with a free month, a founder. Check the Discord role each time.

## Launch (by Dec 20)
- Swap the test keys and price ids for live ones, and make a live-mode webhook with the same events.
- Set `CHECKOUT_ON = true` in `public/club/index.html`, and change the "Founding spots are gone / Join the waitlist" note to point at Join.
- Email the waitlist (`premium_waitlist`) and the 7 free-month members before Dec 27; David approves each email.

## Placeholders for David
- 2-day grace after each paid period (keeps the Discord role steady while a renewal settles).
- `past_due` (card failed, Stripe retrying) keeps access until Stripe gives up.
- Promo codes are allowed at checkout (none exist until you make one).
- Button and note wording on the Club page.
- Free month rule (David, 2026-12-01, db/076): one free month at Jonin rank (300 scrolls), once per account. No 50-card path, no Kage month.
- Not built yet: the free month for **paying** members (a Stripe credit on their next bill). Until then check_reward_50() records it in `reward_50` with granted = false and note 'paying member: Stripe credit owed', to apply by hand.
