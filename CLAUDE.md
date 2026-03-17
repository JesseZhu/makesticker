# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MakeMeme is an AI-powered meme generator web application built with Next.js 16, Supabase, and Google Gemini AI. Users can upload images and generate memes with AI-generated captions in various artistic styles.

## Tech Stack

- **Framework**: Next.js 16 (App Router) with React 19
- **Styling**: Tailwind CSS v4, shadcn/ui components, framer-motion
- **Database**: Supabase (PostgreSQL) with Row Level Security (RLS)
- **Authentication**: Supabase Auth
- **Payments**: Creem (payment processor via `@creem_io/nextjs`)
- **AI**: Google Gemini 1.5 Flash for caption generation
- **i18n**: Custom React Context solution (English/Chinese)

## Common Commands

```bash
# Development
npm run dev          # Start development server on http://localhost:3000

# Build & Production
npm run build        # Build for production
npm run start        # Start production server

# Linting
npm run lint         # Run ESLint
```

## Architecture

### Server Actions (`src/app/actions/`)
Backend logic executed on the server but callable from client components:
- `generate-meme.ts` - Core meme generation: credit deduction, image upload to Supabase Storage, Gemini AI caption generation, database persistence
- `creem-actions.ts` - Payment product fetching and checkout session creation
- `user-actions.ts` - Check-in system, credit refresh, transaction history

### API Routes (`src/app/api/`)
- `api/checkout/route.ts` - Creates Creem checkout sessions
- `api/webhooks/creem/route.ts` - Handles payment webhooks (add credits on successful payment)
- `api/health/route.ts` - Health check endpoint

### Database Schema (`memo/`)
SQL migrations for Supabase:
- `init-supabase-db.sql` - Initial schema: profiles, memes, transactions tables with RLS policies
- `add-plans-and-payments.sql` - Subscription plan support and payment processing function
- `add-credits-expiration.sql` - Credit expiration logic
- `update-checkin-transactions.sql` - Daily check-in system

### Client Components (`src/components/`)
- UI components from shadcn in `src/components/ui/`
- `i18n-provider.tsx` - Internationalization context (en/zh)
- `theme-provider.tsx` - Dark/light mode with next-themes

### Key Integrations
- **Supabase Storage**: Stores uploaded images in `memes` bucket
- **Supabase RLS**: Users can only access their own data
- **Gemini AI**: Generates witty top/bottom captions in JSON format

## Environment Variables Required

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
GEMINI_API_KEY
CREEM_API_KEY
CREEM_WEBHOOK_SECRET
NEXT_PUBLIC_SITE_URL
```
