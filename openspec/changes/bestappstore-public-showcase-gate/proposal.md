# Proposal: BestAppStore Public Showcase Gate

## Why

Render Maintenance Mode blocks every public request. The launch path needs both an emergency,
presentation-only containment mode and a normal mode where the completed public presentation is
open while existing entitled members can sign in and use only approved tools.

## Scope

- Allow only approved public GET/HEAD pages, required display assets, and `/api/version`.
- Keep verified historical PAYUNi callback POST routes reachable without changing callback logic.
- Make Lumi catalog and product presentation public while disabling launch/member/payment CTAs.
- Keep Lumi catalog and product presentation public in normal member mode without requiring an entitlement.
- Permit launch only for explicitly allowlisted Lumi External Web Apps after server-side authentication and entitlement checks.
- Reject every other route and method with a non-cacheable 503 response.
- Preserve all MVP payment, entitlement, BFF, external-launch, and ADMIN restrictions.

## Out of scope

- Prisma schema or migration changes.
- ADMIN Recovery CLI work.
- Production deployment, Render settings, payment tests, database writes, or Maintenance Mode changes.
- CIS, Skill Runtime, BFF, new PAYUNi payment, or subscription activation.
