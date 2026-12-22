## ADDED Requirements
### Requirement: Trusted recovery
The service SHALL use only the approved production HTTPS origin for password reset links.
#### Scenario: Untrusted request origin
- **WHEN** the request supplies another host
- **THEN** production links still use https://bestappstore.co.uk

### Requirement: Existing accounts only
Recovery SHALL preserve existing account flows and return a neutral acknowledgement.
#### Scenario: Unknown email
- **WHEN** a new email requests a reset
- **THEN** create no user or token and send no mail

### Requirement: Public authentication limits
The service SHALL limit registration to five per IP per fifteen minutes.
#### Scenario: Reset or expired link resend
- **WHEN** either entry requests mail
- **THEN** enforce shared limits of ten per IP and three per normalized email in fifteen minutes with a sixty-second cooldown
