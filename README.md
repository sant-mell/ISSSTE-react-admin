# Padrón Infantil: Crecimiento y Desarrollo Saludable

> **Preview only. Not an official or government-operated site.**
> Developed together with the ISSSTE and currently under evaluation for real implementation by the Mexican government. This public build is a non-official preview: it is not hosted or operated by the ISSSTE or the Government of Mexico, and it does not imply their endorsement. Their names and logos appear only to reproduce the institutional look of the interface. Every record in this repository is fictitious, and the running app shows a permanent "VISTA PREVIA" banner and watermark on every screen.
>
> Live preview: https://sant-mell.github.io/ISSSTE-react-admin/ (frontend only; the API and database are not hosted, so sign-in is not available there).

A web platform for registering children enrolled in day-care centers (EBDIs) and tracking their growth against WHO and CDC reference curves. The sensitive part is the data: it holds children's identities and health measurements, so most of the design effort went into **protecting personal data and limiting who can see what**.

## What it does

- Registers children (infantes), their guardians and their clinical history.
- Records height, weight and head-circumference measurements and computes nutritional status with the **LMS method** (z-scores and percentiles) against WHO and CDC tables, loaded from the CSVs in `database/referencias/`.
- Plots growth charts per child.
- Gives each kind of user a different view: ISSSTE staff by role and geographic scope, and guardians only their own child.

## Architecture

| Layer | Stack |
|---|---|
| Frontend | React 19, TypeScript, Vite 6, [Refine](https://refine.dev) 5, Ant Design 5, `@ant-design/plots` |
| Backend | Node.js (ESM), Express 5, `helmet`, `express-rate-limit`, `argon2`, `jsonwebtoken`, `validator` |
| Database | MariaDB (InnoDB, utf8mb4), schema with `CHECK` constraints and foreign keys |
| Transport | HTTPS everywhere, including local development |

```
frontend/   Refine admin UI (login, children, measurements, users, EBDIs)
backend/    Express REST API under /api (auth, infantes, mediciones, usuarios, ebdi, catalogos, referencias)
database/   schema.sql, seed data, WHO/CDC reference CSVs
```

## Security design

This section describes what the code does today. Each item points at the file that implements it.

### Authentication

- **Two separate login flows.** Staff sign in with email and password. Guardians sign in with the child's enrollment number, CURP and surnames, so they never need an account or a password to leak. ([`auth.js`](backend/src/routes/auth.js))
- **Passwords hashed with Argon2** (`argon2.hash`), a memory-hard function. Nothing is stored or logged in plain text.
- **Brute-force resistance, in two layers.** `express-rate-limit` allows 10 failed attempts per IP per 15 minutes and does not count successful logins. Separately, each account locks after 5 consecutive failures, tracked in the database, and the counter resets on success.
- **No account enumeration.** An unknown email and a wrong password return the same message. The password is verified before the lock or inactive state is revealed.

### Sessions

- **Short-lived JWT in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie.** The token is not readable from JavaScript, which removes the usual XSS route to stealing it, and the browser will not attach it to cross-site requests, which blocks CSRF.
- **15-minute sliding expiry.** A fresh token is issued on each authenticated request.
- **Role and status are read from the database on every request, not trusted from the token.** Deactivating a user or changing their role takes effect immediately instead of when the token expires.

### Authorization

- **Role-based access control.** Roles are Administrador, Coordinador regional and Personal de estancia, enforced on the server by the `soloRoles(...)` middleware. The React `SoloRoles` guard only hides pages. It is not the control.
- **Row-level scope.** `filtroAlcance` builds a SQL filter from the session, so a user only ever queries children in their assigned region, state or EBDI. A guardian session is pinned to a single `id_infante`. Single-record routes reuse the same filter (`infanteVisible`), which is the defense against IDOR (changing an ID in the URL to read someone else's record).
- User management is restricted to administrators at the router level.

### Protection of personal data

- **Field-level encryption at rest with AES-256-GCM.** Names, surnames, CURP, and guardian phone and email are encrypted before they reach the database, each with a random 96-bit IV and an authentication tag, so tampering is detected on decryption. ([`db.js`](backend/src/db.js))
- **Blind index for lookups.** The CURP is searchable through an HMAC-SHA256 (`hashCurp`) with its own key, so guardian login and duplicate detection work without storing or comparing the plaintext.
- **Separate keys** for JWT signing, encryption and HMAC, all loaded from environment variables and never committed (`.env` is git-ignored, `.env.example` lists the names).
- Optional **TLS to the database** with certificate verification (`DB_SSL_CA`, `rejectUnauthorized: true`).

### Input handling and injection

- **Every SQL query is parameterized** (`?` placeholders through the MariaDB driver). Dynamic filters build the `WHERE` clause from fixed fragments and pass values as parameters.
- Request bodies are capped at 100 KB. Emails are checked with `validator`.
- **Database `CHECK` constraints** act as a second line of defense (valid sex values, admission date after birth date, valid z-score ranges, scope levels), so bad data is rejected even if application validation is bypassed.
- **Multi-step writes run in transactions** and roll back on failure.

### Hardening and error handling

- `helmet` sets security headers. CORS is restricted to a single configured origin with credentials.
- The server listens on `127.0.0.1` by default and is HTTPS-only. Keys and certificates are git-ignored.
- `trust proxy` is set for correct client IPs behind a reverse proxy, so rate limiting works.
- A central error handler maps database errors to generic messages and logs the details server-side only. Clients never receive stack traces or SQL errors.

## Threat model and known limitations

This is a pre-production prototype, and these gaps are stated openly:

- **Not audited or penetration-tested.** There is no automated test suite yet.
- **No audit log.** Access to child records is not written to an immutable trail, which a real deployment handling health data would need.
- **No multi-factor authentication** for staff, and no password-complexity policy beyond a minimum of 8 characters.
- **Guardian login is knowledge-based** (enrollment number, CURP, surnames), which is weaker than a password. The rate limit and lockout mitigate guessing, but the factors are not secrets in the strict sense.
- **Sessions are stateless JWTs.** Logout clears the cookie, but there is no server-side revocation list. The 15-minute lifetime and the per-request database check bound the exposure.
- **Encrypted fields cannot be searched in SQL.** Name search decrypts and filters in application memory, which does not scale to large datasets.
- **Keys come from environment variables.** There is no KMS or key rotation.
- **The seed files contain demo accounts and fictitious CURPs** for local testing. They must never be loaded into any shared environment.

## Run it locally

Requirements: Node.js 18+, MariaDB 10.5+ (for `CHECK` support), and a local TLS certificate (for example generated with `mkcert`).

```bash
# 1. Database
mysql -u root -p < database/schema.sql
mysql -u root -p padron_infantil < database/seed.sql

# 2. Backend
cd backend
cp .env.example .env   # fill in DB_PASSWORD, JWT_SECRET, CLAVE_CIFRADO, CLAVE_HMAC
# CLAVE_CIFRADO must be 32 random bytes in hex, CLAVE_HMAC any strong random hex
openssl rand -hex 32   # run once per secret
# put mi_llave.key and mi_certificado.crt in backend/
npm install
npm run referencias    # load the WHO/CDC reference tables
npm run dev

# 3. Frontend
cd ../frontend
# put localhost.pem and localhost-key.pem in frontend/certs/
npm install
npm run dev            # https://localhost:5173
```

The demo staff and guardian logins are listed in the header comment of [`database/seed.sql`](database/seed.sql).

## Team

Santiago Aguilar, Fernanda Portela and Vladimir Reyes, Tec de Monterrey, in collaboration with the ISSSTE.

## License and use

Growth reference data comes from the WHO Child Growth Standards and the CDC growth charts. It is not a medical device and must not be used for clinical decisions.
