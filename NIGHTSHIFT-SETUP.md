# Night Shift page + admin: setup

Upload every file in this zip to the same paths in the GitHub repo. Your own `config.js` stays as it is (it is not in this zip).

## 1. Database (Supabase → SQL Editor)
Paste all of `supabase/nightshift.sql` and click Run. It creates:
- the episodes, supporters, tip links and pitches tables, with security rules
- two storage buckets: `ns-videos` (private) and `ns-covers` (public)
- EP 1–9 with titles, teasers and covers. EP 1–6 are Public; EP 7–9 are Early.

It is safe to run again.

## 2. Webhook (so tips unlock episodes automatically)
Redeploy the `stripe-webhook` function with the updated `supabase/functions/stripe-webhook/index.ts`. Use the Supabase dashboard (Edge Functions → stripe-webhook → paste → Deploy), or run `supabase functions deploy stripe-webhook`.

No new Stripe events are needed. It still listens to `checkout.session.completed`.

## 3. Stripe tip links
In Stripe, create four Payment Links:
- $3
- $6
- $9
- a fourth with **Let customers choose what to pay** turned on

For each one, set After payment → Don't show confirmation page → redirect to:
`https://www.smartmoneystore.com/nightshift.html?tip=thanks`

Then go to Admin → Night Shift → Tips & Pitches. Paste each link and its `plink_…` id, then click Save.

## 4. Videos
Go to Admin → Night Shift → Episodes. On each episode, tap **Video** and pick its file from `nightshift-web-videos.zip`:
- ep1.mp4 goes on EP 1
- ep2.mp4 goes on EP 2
- and so on through ep9.mp4

These are 6–11 MB web versions. The originals are too big for Supabase's 50 MB upload limit.

## Day to day
- **New episode**: Add episode → upload the video and cover → set status to Early.
- **Posted it on TikTok/IG?** Switch it to Public and save.
- **Someone tipped in cash or by DM?** Tips & Pitches → Supporters → enter their email → Unlock.
- **Character pitches** from the page show up under Tips & Pitches.

## What viewers see
- `nightshift.html` is linked as **After Hours** in the site menu.
- Early episodes show a lock to everyone except supporters and you.
- Viewers who tip while signed in are unlocked as soon as Stripe confirms the payment.
- Viewers who tip while signed out are asked to sign in first. They can still tip without unlocking.
- Videos stream through links that expire after 3 hours. The files can't be shared or downloaded directly.
