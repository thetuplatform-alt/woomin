# Public Showcase Gate Specification

## Requirement: fail-closed activation

The server SHALL enable Public Showcase Mode when `PUBLIC_SHOWCASE_MODE` is absent, empty, invalid,
or true. Only the explicit value `false` SHALL disable it.

## Requirement: public route allowlist

In showcase mode the server SHALL allow GET and HEAD only for `/`, `/help`, `/support`, `/terms`,
`/privacy`, `/lumi-series`, safe single-slug Lumi detail pages, required presentation assets, and
`/api/version`. Encoded, ambiguous, nested-launch, or non-allowlisted paths SHALL be rejected.

## Requirement: protected functionality

Member, Auth, ADMIN, course, CIS, tool, BFF, order, checkout, payment creation, subscription, cron,
and all other routes SHALL remain inaccessible. Public-page methods other than GET/HEAD SHALL fail.

## Requirement: callback compatibility

POST requests to PAYUNi notify, return, period-notify, and period-return SHALL reach the existing
handlers. The gate SHALL NOT change or bypass their cryptographic verification, merchant/provider
identity, amount validation, state transition, or idempotency behavior.

## Requirement: presentation-only Lumi

The Lumi catalog and product descriptions SHALL be viewable without entitlement in showcase mode.
Login, purchase, checkout, and tool-launch CTAs SHALL be hidden or disabled, and launch routes SHALL
remain blocked.

## Requirement: public catalog in normal member mode

When `PUBLIC_SHOWCASE_MODE=false`, unauthenticated visitors SHALL be able to view the Lumi catalog
and published product details without an entitlement. Public presentation SHALL NOT expose member
data, administrative fields, or external launch targets.

## Requirement: fail-closed member launch

Actual tool launch SHALL remain a separate server-side operation. A tool SHALL launch only when its
slug is explicitly allowlisted for phase one, its runtime is `EXTERNAL_WEB_APP`, it is published and
active, the requester is authenticated, the requester has the active unexpired entitlement attached
to that tool, and its database-controlled target is a safe HTTPS URL. The initial allowlist SHALL be
empty. UI availability state SHALL NOT grant access.

CIS, Skill Runtime, BFF, new payment creation, and subscriptions SHALL remain unavailable in this
phase.
