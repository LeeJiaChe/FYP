# Authentication and Transactional Email Setup

This application keeps its existing signed JWT session in the HttpOnly
`fyp_session` cookie. Google Identity Services proves a Student's external
identity only; it does not replace the application session system. Driver and
Admin accounts continue to use an application email and password.

## Google Student sign-in

The configured WSL workstation already has verified Google Student settings. Use the [normal launcher](DEVELOPMENT.md#normal-shared-development) and open [Sign in](http://localhost:3001/login). Keep the exact Student email suffix and the independently verified Workspace hosted domain in private configuration. Password-based Student registration and email-verification endpoints require a verified disposable fixture.

### Configuring a new environment

1. In Google Cloud Console, select or create the project used for this
   application.
2. Configure the Google Auth Platform branding/audience settings appropriate
   for the operator's Workspace deployment.
3. Under **Clients**, create an OAuth client with application type **Web
   application**.
4. Add only approved browser origins under **Authorized JavaScript origins**.
   Use the exact HTTPS origin for hosted environments. The configured local
   browser origin is `http://localhost:3001`.
5. This application uses the GIS JavaScript popup callback and sends the
   returned ID token to its own `/api/auth/google/student` endpoint. It does not
   use the OAuth authorization-code redirect flow, so no redirect URI is needed
   for this implementation.
6. Set the Web Client ID as `NEXT_PUBLIC_GOOGLE_CLIENT_ID`. A client ID is a
   public identifier, not a secret. The backend uses the same value as the
   mandatory ID-token audience.
7. Leave `GOOGLE_STUDENT_HOSTED_DOMAIN` blank until the institution confirms
   the Workspace `hd` claim and the owner approves the exact value. Configure
   that value independently of the fixed Student email suffix
   `@student.tarc.edu.my`.

The browser passes the hosted domain as an account-chooser hint only. The
backend verifies the Google signature, audience, issuer, expiry, verified email,
exact email domain, and `hd` claim with `google-auth-library`. An address suffix
alone is never accepted. The database stores Google `sub` as the stable provider
subject and never stores the raw ID token, access token, or refresh token. No
Google API scopes for Gmail, Drive, Calendar, Contacts, or profile writes are
requested.

### Verify the real Workspace claim

Use a real TAR UMT Student Workspace account in a controlled environment after
the JavaScript origin is authorized. Complete the GIS chooser and inspect only
the backend's safe success/rejection result. Do not log or paste the raw ID token
into project logs or documentation. If an otherwise valid institutional account
is rejected specifically for hosted domain, confirm the Workspace account's
primary `hd` value with the institution/operator and change
`GOOGLE_STUDENT_HOSTED_DOMAIN`; do not weaken the backend to an email-suffix-only
check.

If either Google setting is empty, Student SSO is unavailable. The backend
rejects sign-in and previously issued onboarding state in that configuration. Staff password login and an
explicitly enabled local demo flow remain usable.

## Resend transactional email

1. Create a Resend account for the project/operator.
2. Add a sending domain that the project/operator owns or is authorized to use.
3. Publish and verify the DNS records required by Resend, including its current
   SPF/DKIM instructions.
4. Create a restricted production API key and set it as `RESEND_API_KEY` on the
   server only.
5. Set `EMAIL_FROM`, for example
   `TAR UMT Shuttle <notifications@your-owned-domain.example>`, using the verified
   domain.
6. Set `APP_BASE_URL` to the public HTTPS application origin. Password-reset and
   compatibility verification links are derived from this value.

Do not use or impersonate `tarc.edu.my`, `tarumt.edu.my`, or another university
domain unless its owner has explicitly authorized the sender and completed the
required Resend/DNS verification. Never rename `RESEND_API_KEY` to a
`NEXT_PUBLIC_*` variable.

A configured sender and key enable legitimate delivery in development or
production. Without delivery, public recovery requests return a generic result.
Development alone never enables a preview. A preview requires
`FIXTURE_EMAIL_PREVIEW_ENABLED=true`, an explicit disposable operation
acknowledgement, verified local PostgreSQL fixture identity using the real
Prisma client, and a matching dedicated loopback application origin. Production
never returns preview credentials. Ordinary browser verification runs with
preview disabled.

Verification and reset links carry the credential in the URL fragment. The
credential is absent from the initial HTTP request URL and is submitted by the
client in the verification or reset POST body. Keep body logging off for these
endpoints and verify provider click tracking is disabled before live delivery.
Issue a fresh link for local fixtures generated with the earlier URL format.

## Local demo configuration

Demo behavior is opt-in with two independent settings:

```dotenv
NEXT_PUBLIC_DEMO_MODE="true"
DEMO_STUDENT_PASSWORD_LOGIN_ENABLED="true"
```

Start `npm run demo:fixture` through the disposable runner. The three Quick
Login buttons and Student password compatibility require a verified fixture
database. The public flag controls visibility. The server flag only works in a
non-production process with live fixture proof. Ordinary staff credentials keep
working independently, while public fixture passwords are rejected outside the
verified environment.

Keep both values `false` in normal production. The seeded Student accounts are
development fixtures and intentionally have no fake Google external identity.

## Local Student account review

Only an Admin can search the bounded Student directory, inspect passenger history or change local account status. A reasoned suspension or reactivation increments the session version and records the actor, time and reason. Existing passenger obligations and history remain available to authorized operators. Local status applies to the prototype's account. Manual boarding requires visual confirmation of the physical identity card for all manual methods.

## Shared development status

The [completed shared upgrade](HANDOFF.md) includes nullable Student passwords,
`GOOGLE_WORKSPACE_VERIFIED` and `ExternalAuthIdentity`. Google Student sign-in
and real email delivery remain disabled pending separate provider approval and
validation. Do not replay migrations, run `prisma db push`, reset or seed the
shared database for authentication setup.

## Controlled operator acceptance

- Set up an approved HTTPS staging origin, a staging OAuth client with that JavaScript origin, and a separate controlled staging database. Use an institution-approved test account. The operator completes the first GIS sign-in and required Student ID form, reloads and signs in again, then checks that the same Student and history are retained. Test rejection of an out-of-domain account, sign out and confirm a protected page requires authentication. Record only date, staging origin, tested SHA and outcomes.
- Verify the approved sender domain in the Resend dashboard, set its restricted API key and a verified sender, and configure the staging origin as `APP_BASE_URL`. Request a staff reset only for an approved staging recipient. Confirm delivery, open the link, reset, verify the old session and used link are rejected, then sign in with the replacement password. Record delivery metadata and outcomes without copying the reset link.
- Keep request body logging off and use the owner-reviewed deployment and [recovery procedure](DEPLOYMENT_AND_RECOVERY.md) before enabling providers on a shared database.

[Google Identity token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
[Resend domain verification](https://resend.com/docs/dashboard/domains/introduction)
