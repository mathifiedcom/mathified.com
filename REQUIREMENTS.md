# Mathified.com: what the system must do

Source: Tyne, 2026-12-08. Every promise on the site must be backed by the system. Read this before building payments, booking, accounts or the portal.

## Products and how each becomes credits
| Product | Price | Credits | Length | Expires |
|---|---|---|---|---|
| Lite plan | $105/mo | 2 sessions per billing month | 55 min | Reset on billing date, no rollover |
| Standard plan | $155/mo | 3 per month | 55 min | Same |
| Core plan | $210/mo | 4 per month | 55 min | Same |
| Intensive plan | $315/mo | 6 per month | 55 min | Same |
| 5-session pack | $250 | 5 | 55 min | Decide with Grace (suggest 90 days) |
| Single 55 min | $55 | 1 | 55 min | Booked at purchase |
| Single 30 min | $35 | 1 | 30 min | Booked at purchase. Single only, never part of a plan |
| Group session | $30 per student | 1 group seat | 55 min | Booked at purchase |
| Free assessment | $0 | n/a | 15 min | n/a |

## Credit ledger (Supabase)
- Tables: families (parent profile), students (per family, Google email for Classroom), credit_ledger (every +/- with reason, Stripe or Cal.com id), bookings.
- Stripe webhook: checkout/invoice paid -> add credits. Subscription renewal (invoice.paid) -> reset monthly credits. Cancel -> credits stay until period end.
- Cal.com webhook: booking created -> use 1 credit. Canceled 24+ hrs ahead -> return credit. Canceled under 24 hrs or no-show -> stays used.
- Subscriber/pack booking page only shows to signed-in families with credits left. Single sessions and groups pay at booking.

## Grace's admin dashboard
- Per family and student: bought, booked, used, remaining, next session, plan and renewal date.
- Upcoming sessions list, no-shows, late cancels.
- Mark a session no-show; add or remove a credit by hand with a note.

## Family portal (My Mathified)
- Sign in with Google, Apple, Microsoft (Supabase Auth).
- See credits left, upcoming and past sessions, book, reschedule, cancel.
- Manage plan (upgrade, downgrade, cancel, card) via Stripe customer portal.

## Site promises to back up
- Hours reset monthly, no rollover; 24-hour cancel rule; no-show = used.
- Google Meet link in every confirmation and reminder (Cal.com + Google Calendar).
- Parent progress updates and weekly progress reviews (Classroom + session notes).
- Sibling discount (Stripe coupon on additional student subscriptions).
- Upgrade or downgrade anytime (Stripe customer portal, prorated).
- Every student auto-invited to Grace's Google Classroom on purchase; groups get their own class.
