# Optional encrypted workspace sync server

The static website needs no server to use local encrypted snapshots. Use this optional single-tenant opaque vault only if the employer permits it and an approved administrator can operate it. It is a reference deployment, not an enterprise-certified CRM, SSO or multi-user access-control system. Do not deploy sensitive production recruitment data without a security/privacy review.

## Configuration
- Install Python 3.12+ and dependencies from requirements.txt in an isolated environment. Test using synthetic data.
- Generate a random access token with Python: import secrets; secrets.token_urlsafe(48). Put it in an approved secrets manager as EMI_VAULT_TOKEN; never commit, print in logs, put in URLs or share in chat. The token authenticates access to the entire one-user vault. Rotate it when needed.
- Set EMI_VAULT_DB to a durable private SQLite path outside the repository and publicly served directory. The server creates mode 0600 database and mode 0700 parent when needed. Keep encrypted backups under your approved policy.
- Set EMI_ALLOWED_ORIGINS to comma-separated exact website origins (scheme and host, optionally port; no trailing slash). For a GitHub Pages site, origin is the GitHub Pages hostname, not the repo path. Origin restrictions do not replace authentication.
- Run from this directory: python -m uvicorn server:create_app --factory --host 127.0.0.1 --port 8787 --no-access-log.
- For actual cross-device use, place a properly configured TLS reverse proxy in front of the loopback service, enforce request-size limits, rate limiting, secure logs, and monitoring. Do not expose an unauthenticated HTTP server. Use an organization-approved host, persistent volume, backups, and credential lifecycle.
- In the site's Consultant workspace, open Encrypted backup and optional cross-device sync; turn off legacy unencrypted saving; set a unique strong encryption passphrase and approved HTTPS origin plus access token. Check remote revision, then push encrypted snapshot or restore. The passphrase never leaves the browser. A second device uses the same server, token and passphrase to check and restore; no background sync or live collaboration.
- A push uses expected revision; stale writers receive HTTP 409. Check and review or restore latest state before replacing. Download the remote encrypted version before replacing if you need a recoverable copy. Explicit delete clears active encrypted remote content with a revision tombstone; server backups and prior exported copies remain subject to separate deletion policy.
- Lost passphrase means encrypted data cannot be recovered. Secure the browser, site origin and deployment supply chain; encryption does not protect unlocked data or a compromised web app. No claim of enterprise-grade security or compliance.

## Protocol
GET /v1/vault returns revision and envelope (encrypted JSON string or null). PUT accepts expected_revision and envelope. DELETE accepts expected_revision. All requests require a Bearer token. CORS restricts approved browser origins; 409 protects same-vault concurrent writes. Server stores opaque ciphertext in SQLite; not plaintext, passphrases or authentication tokens. Token and endpoints are entered by the user; no provider is preconfigured.

## Tests
Install httpx for testing alongside requirements.txt; run python -m unittest -v test_server.py. Use staged review, then evaluate with an organization's security administrator. Production TLS, backup recovery, rate limiting, penetration tests and identity-management requirements remain operator responsibilities.
