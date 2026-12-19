# API docs off in production, and the headers and TLS wording aligned with the code

- **Decision IDs:** audit decision 12 (Swagger in production) and review finding 3 (headers and TLS wording), 2026-12-15
- **Status:** accepted (owner approved 2026-12-15)
- **Date:** 2026-12-15
- **Repositories:** Platform only.

## Context

`main.ts` served Swagger UI (`/docs`) and the OpenAPI document (`/docs-json`) unconditionally. nginx already answers 404 for `/docs*` (a prefix match), so production was covered by one layer only. Separately, `AGENTS/SECURITY.md` described the headers and TLS more strictly than the code did: it said TLS 1.3 enforced (nginx allows 1.2 and 1.3), `X-Frame-Options: DENY` (Helmet's default is `SAMEORIGIN`), HSTS of one year with subdomains (nginx sent 180 days without `includeSubDomains`), and class-validator (the API validates with the shared Zod schemas).

## Options considered

Swagger: (a) disable it when `NODE_ENV=production`; (b) put it behind authentication (one more credential, and nginx already hides it); (c) leave it served (low real risk, because the repository and `API_REFERENCE.md` are public, but it leaves one layer and contradicts the written rule).

Headers and TLS: change the code to the text, or the text to the code, per item.

## Decision

- **Swagger:** option (a). `areApiDocsEnabled(env)` is false only for `NODE_ENV=production`. The local rig runs `NODE_ENV=staging`, so `pnpm qa:api-fuzz` keeps working. nginx keeps its 404 as the second layer.
- **Frame refusal:** change the code. Helmet runs with `frameguard: deny` and a CSP `frame-ancestors 'none'`: the API is never shown in a frame.
- **HSTS:** change the code. nginx now sends `max-age=31536000; includeSubDomains` (one year, subdomains), the value the text states and Helmet's own. nginx already hides the API's header so a client sees exactly one.
- **TLS:** change the text. TLS 1.2 and 1.3 stay on: a 1.3-only server would cut off older Android phones that the mobile app still supports.
- **Validation wording:** change the text. The API uses the shared Zod schemas through `ZodValidationPipe`, not class-validator.

## Reasons

- Two layers for the API description (code and proxy) mean one slip cannot expose it.
- The frame and HSTS changes cost one line each and make the documented value true.
- Dropping TLS 1.2 gains little for a JSON API and loses real clients.

## Consequences

- No Swagger UI on a production host. Developers use `API_REFERENCE.md`, the local rig, or `/docs` on a non-production run.
- A staging host that runs the production image or the production compose (`NODE_ENV=production`) has no `/docs-json`; the fuzz is rig-only by design.
- **Not checked:** what a client sees through nginx and TLS (no server exists, BL-063). The `Referrer-Policy` value is `strict-origin-when-cross-origin` from nginx and `no-referrer` from Helmet: both reach the client today. If it matters, hide one of them at the proxy; that needs a server to confirm.
