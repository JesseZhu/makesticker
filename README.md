This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Creem payment reconciliation

This project now includes a backend reconciliation job for the case where Creem has already charged a user but the webhook flow did not grant local entitlements.

- Route: `GET/POST /api/cron/reconcile-creem`
- Auth: `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`
- Mode: add `?dryRun=1` to inspect what would be recovered without writing data
- Optional params: `lookbackHours`, `maxPages`, `pageSize`

Example:

```bash
curl -X POST "http://localhost:3000/api/cron/reconcile-creem?dryRun=1&lookbackHours=72" \
  -H "Authorization: Bearer $CRON_SECRET"
```

Required env vars:

- `CREEM_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `CRON_SECRET`

What it does:

- Scans recent paid Creem transactions
- Re-maps Creem customers back to local users by `creem_customers.user_id` or `profiles.email`
- Grants missing one-time credits or subscription credits through the same entitlement service used by webhooks
- Skips already completed orders and already processed subscription grants
