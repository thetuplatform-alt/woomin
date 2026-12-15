# Design

## Default-safe mode

`PUBLIC_SHOWCASE_MODE` is enabled unless its value is explicitly `false`. This means a deployment
cannot accidentally expose the full application because an environment variable is absent.

## Request policy

A pure request-policy module classifies method and raw pathname before the existing Auth.js
middleware. It rejects encoded or ambiguous paths, allows only exact page/asset/version routes,
and permits POST only for the four verified PAYUNi historical callbacks. Callback handlers retain
their existing signature, merchant, provider, amount, status, and idempotency checks.

## Presentation and member behavior

Lumi catalog/detail pages are public presentation surfaces in both modes. Showcase mode keeps
login/member menus hidden and all launch CTAs disabled. Normal mode restores Auth.js and member
menus, but public presentation never grants tool access.

Every launch remains a separate server request. A default-empty slug allowlist admits only approved
External Web Apps, then the existing route verifies publication state, session, active entitlement,
and a controlled HTTPS target. The UI `launchAvailable` value is presentation metadata only and is
never an authorization input.

## Rollback

Render Maintenance Mode remains enabled throughout local verification and deployment. Re-enabling
platform Maintenance Mode is the immediate runtime containment action after public release.
