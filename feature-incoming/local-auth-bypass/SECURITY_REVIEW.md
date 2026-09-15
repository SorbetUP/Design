# Local auth bypass

- Request: Allow the cloned Onlook app to run locally without interactive Supabase login while preserving production authentication and authorization.
- Level: medium
- Date: 2026-09-15
- Slug: local-auth-bypass

## Threat Model
- Assets: User/project data, Supabase credentials, tRPC mutations, storage operations.
- Entry points: Next.js server layouts, tRPC context, RSC tRPC context, browser navigation.
- Actors: Local developer; any process or user able to reach a development server.
- Assumptions: The bypass is for a local development instance and the seed user/database are available.

## Data Flow
- [x] When enabled, missing Supabase sessions resolve to the fixed local seed user.
- [x] Production and non-development environments continue using Supabase sessions.
- [x] AI requests use the local OpenCodex-compatible endpoint configured by `OPENCODEX_BASE_URL`.
- [ ] Do not expose a development server publicly while the bypass is enabled.

## AuthN/AuthZ
- [x] Bypass requires `NODE_ENV=development` and `ONLOOK_LOCAL_AUTH_BYPASS=true`.
- [x] Protected tRPC procedures still run their existing project/user authorization checks.
- [x] Subscription gating is skipped only for local development routes.
- [ ] Keep the flag false in shared/staging/production environment configuration.

## Input Validation
- [x] Existing Zod validation and tRPC procedure boundaries remain unchanged.
- [x] No client-provided user ID is trusted for the effective session user.

## Secrets Handling
- [x] No credentials or Supabase tokens are hard-coded into environment files.
- [x] OpenCodex API keys remain optional and are read from environment variables only.
- [ ] Use local Supabase service/database credentials only on the developer machine.

## Logging and Monitoring
- [x] The bypass does not log tokens or credentials.
- [ ] Verify deployment logs do not show the bypass flag enabled.

## Dependencies and Config
- [x] No new dependencies.
- [x] The flag is documented in `apps/web/client/.env.example`.
- [x] OpenCodex defaults to loopback `http://127.0.0.1:10100/v1` and model `gpt-5.5`.

## Tests
- [ ] Run `bun run typecheck` after installing dependencies.
- [ ] With the flag enabled in development, verify `/projects` and `/projects/import` do not redirect to `/login`.
- [ ] With the flag disabled, verify an unauthenticated request still redirects or returns `UNAUTHORIZED`.
- [ ] Verify a production build cannot activate the bypass.

## Risks
- [x] A publicly reachable development server would be effectively unauthenticated.
- [x] The fixed seed identity can access any local data associated with that seed user.
- [ ] Review whether storage/admin operations need a separate local-only policy before using them.

## Rollout
- [x] Keep the default false and enable only in a local `.env.local`.
- [ ] Remove or disable the flag before deploying outside local development.
