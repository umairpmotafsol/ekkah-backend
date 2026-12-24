# Frnakh API

NestJS + MongoDB backend for the Frnakh app.

## Run locally

Needs Node 22+, and Docker (Colima or Docker Desktop).

```bash
npm install
cp env/.env.example env/.env.development   # then fill the local values
npm run db:up                              # MongoDB on 27017, Mailpit on 1025 / UI http://localhost:8025
npm run seed                               # roles and the admin user
npm run start:dev                          # API on http://localhost:8000/api/v1, Swagger on /docs
```

Locally every email goes to Mailpit; open http://localhost:8025 to read the sign-in codes.

## Tests

```bash
npm test                  # unit tests
bash test/e2e-auth.sh     # API end to end; needs the server, MongoDB and Mailpit running
```

## App sign-in (Sprint 1)

| Method | Path | What it does |
|---|---|---|
| POST | `/auth/guest` | Creates a guest account and returns its tokens |
| POST | `/auth/email/request-otp` | Emails a 6-digit code (one per minute per email) |
| POST | `/auth/email/verify-otp` | Checks the code, signs in or creates the account |
| POST | `/auth/google` | Signs in with a Google ID token |
| POST | `/auth/refresh-token` | New access token; send the refresh token as `Authorization: Bearer` |
| POST | `/auth/logout` | Clears cookies (the app deletes its stored tokens) |
| GET | `/home` | Level, points and streak for the Home screen |
| DELETE | `/users/me` | Deletes the account |

- Sign-in responses return `token` (access, 1 day) and `refreshToken` (30 days). Send `Authorization: Bearer <token>` on every call.
- Send `guestToken` with `verify-otp` or `google` to keep a guest's progress. If the email already has an account, that account is used and the response has `guestProgressDiscarded: true`.
- Codes are stored hashed, expire after `OTP_EXPIRES_SECONDS`, work once, and lock after `OTP_MAX_ATTEMPTS` wrong tries.

## Production settings (`env/.env.production`)

- `MONGODB_URI`: MongoDB Atlas connection string, with `<PASSWORD>` where `MONGODB_PASSWORD` goes.
- `SMTP_*`: the client's SMTP, or SendGrid (`smtp.sendgrid.net`, port 587, user `apikey`, password = API key).
- `GOOGLE_CLIENT_IDS`: the Google OAuth client IDs (web/server, Android, iOS), comma separated.
- `AWS_REGION` must be set: the S3 service needs it at startup.

Env files hold secrets and are not committed; only `env/.env.example` is.
