# Phase 0 decisions and platform checks

Checked on 2026-12-05. This records the original planning choices. The Supabase project was provisioned afterward. The actual Cloudflare project uses Workers static assets instead of the originally planned Pages service. Platform terms can change; recheck the linked primary sources before static hosting.

## Product decisions for version 1

| Topic | Decision | Reason or consequence |
| --- | --- | --- |
| Household access | Type a household name; no account, email, or password | Matches the requested simple shared access. The name does not protect data. |
| Shared data | Everyone using the same normalized name sees and may edit one household | A name collision joins unrelated people to the same data. There is no owner role. |
| Currency | MYR by default; one currency per household | Price entry and alert display have a defined unit. No automatic historical conversion. |
| Timezone | `Asia/Kuala_Lumpur` by default; one timezone per household | Purchase-date default, 365-day cutoff, and reminders use one calendar. |
| Languages | English and Simplified Chinese (`zh-CN`); selected per device | Members may use different UI and push languages. |
| Item alerts | Enabled when an item is created; shared on/off switch afterward | The switch is separate from purchase rows. Push still requires device opt-in. |
| Recipients | Every subscribed device in the household | No personal accounts exist to select recipients by member. |
| Reminder time | 09:00 household-local time on the predicted date | No advance warning in version 1. Late sends are marked overdue. |
| Reminder guarantee | Best effort | Supabase Free can pause, and device push delivery is conditional. |
| Static host | Cloudflare Pages was the initial plan; the actual project uses Workers static assets | Both can host a built PWA. The Workers deployment is not yet live. |
| Database region | Singapore (`ap-southeast-1`) was the initial plan; the actual project is in Sydney (`ap-southeast-2`) | Project region affects network latency, not the household timezone. Moving regions later requires a new project and migration. |

The earlier request to use a household name without sign-in is treated as acceptance of its stated collision and unrestricted-edit risk. These defaults are practical first-version choices; the user may change them before implementation or service creation.

## Verified platform limits and behavior

| Check | Current documentation and consequence |
| --- | --- |
| Supabase Free capacity | The [pricing page](https://supabase.com/pricing) lists 500 MB database size, 5 GB egress, and 500,000 Edge Function invocations. This is ample as an initial target for a few households, but usage still needs monitoring. |
| Supabase inactivity | [Free-project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) says low database activity over about seven days can pause a project. It is not guaranteed that periodic scheduled work prevents this. While paused, the database and scheduled reminders are unavailable until the owner resumes the project. |
| Supabase backups | The [production checklist](https://supabase.com/docs/guides/deployment/going-into-prod) says downloadable database backups are unavailable on Free. The app's JSON export is therefore an important user backup, but it only contains data still within retention. |
| Scheduled work | [Supabase scheduling](https://supabase.com/docs/guides/functions/schedule-functions) supports `pg_cron` with `pg_net` to invoke Edge Functions. Keep the scheduler's service key in Supabase Vault. |
| Function limits | [Edge Function limits](https://supabase.com/docs/guides/functions/limits) list a 150-second free-plan wall-clock limit and 2-second CPU limit per worker. Keep alert batches small and idempotent. |
| Public API | [Function authentication modes](https://supabase.com/docs/guides/functions/auth) allow a public handler with `verify_jwt = false` and `auth: 'none'`. The public handler must validate input and limit its operations. Scheduled functions use a secret mode; never send their secret key to a browser. |
| Static hosting | [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) document a Free tier, including 500 builds per month and a 25 MiB maximum per asset. [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) is available if the project has no Git remote; Git integration is preferable after one is established. |
| Web Push | [MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation) documents push handling by a service worker while the app is closed. A secure HTTPS context and user permission are required. [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) requires iPhone/iPad users to add the web app to the Home Screen before granting Web Push permission. |
| Region | [Supabase regions](https://supabase.com/docs/guides/platform/regions) lists Singapore as `ap-southeast-1` and says a project's region cannot be changed without creating and migrating to another project. |

## Operational design decisions

1. Run a 15-minute UTC scheduler for reminders. Each run checks which household timezones have reached 09:00 and uses a delivery key of item, device subscription, and predicted date. This supports later timezone changes without one cron job per household. Run physical purchase cleanup daily; API reads independently enforce the retention window.
2. If a free project is paused, the app shows a service-unavailable state. After the project is resumed, the next alert run can send due reminders marked overdue and the app shows overdue items. It cannot recreate a notification at the original missed time.
3. Restrict direct anonymous table access. Put supported household operations behind one validated public Edge Function. This reduces accidental exposure of database internals but cannot prevent access by a person who knows a household name.
4. Keep the Supabase secret key and Web Push private key only in Supabase-managed secrets. The browser may contain only public configuration.
5. Use the Cloudflare Workers `workers.dev` address for the first deployment. Workers Builds is connected to a copied GitHub repository. No custom domain is required.

## Remaining prerequisites, not product-design blockers

- Complete the existing Cloudflare Workers deployment. Its copied GitHub repository needs the app files before the build can succeed.
- Obtain real Android, desktop, and (if required) iPhone devices for closed-app push testing.
- Document who will monitor Supabase's pause warning emails and resume the project. Those emails go to the service owner, not to TimeToShop household members.
