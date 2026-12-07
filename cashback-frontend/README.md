# Cashback+ frontend

The frontend uses React 19, declarative React Router 7, Vite 6.4 (a security-supported branch), TypeScript 4.9.5 and standalone Jest 27. The Node 24 CI/runtime contract is unchanged.

## Development

Run npm start for the loopback-only dev server on 127.0.0.1:3000. HOST and PORT remain explicit overrides; containers explicitly bind 0.0.0.0 behind their existing loopback publications. strictPort prevents silent fallback. Host validation remains enabled. No browser opens automatically.

The existing setupProxy.js guard is used unchanged by the Vite server. /api forwards only to the fixed local historical backend; its financial read exception and write denial remain unchanged. Do not use it to access production.

HTTPS=true requires explicitly supplied SSL_CRT_FILE and SSL_KEY_FILE. These paths/contents are server-only and never enter the public environment. An incomplete HTTPS configuration fails instead of falling back to HTTP.

The native JavaScript config loader creates no bundled temporary config. Restart the dev server after editing scripts/public-environment.cjs or setupProxy.js; native loading does not automatically restart on imported-config changes.

## Commands

- npm run typecheck retains the existing compiler checks.
- npm run lint checks the source graph reachable from the application entry, including lazy routes. Builds independently lint their actual Vite module graph with the original react-app/react-app-jest rules. Errors fail; CI warnings also fail. No lint cache or automatic fixes are used. Tests not compiled into the application are outside the original build-lint scope; a separate all-src audit retains their existing lint debt rather than suppressing it.
- npm test uses standalone Jest, JSDOM and Babel; outside CI it watches changes.
- CI: npm test -- --watchAll=false --runInBand --no-cache --detectOpenHandles.
- npm run build generates the unchanged public search index, then writes the Vite production build to build/.
- prestart also regenerates the public search index.

BUILD_PATH overrides the generated output location. CASHBACK_VITE_CACHE_DIR overrides the development dependency cache. Use an owned directory on D: for qualification. Source maps remain enabled unless GENERATE_SOURCEMAP=false is explicitly set, as in the existing isolated staging image. Serve production assets with SPA history fallback; Vite dev is not a production server.

## Public environment contract

Only exact keys in scripts/public-environment.cjs are substituted. No automatic VITE_* or broad REACT_APP_* exposure is enabled. Never put a secret in a public key. Unknown keys and secret-bearing prefixes are not exported.

| Public key | Existing semantics/default |
| --- | --- |
| PUBLIC_URL | Empty/root asset base unless explicitly supplied |
| REACT_APP_API_BASE | Existing localhost:3001 default; staging requires /api |
| REACT_APP_STAGING | Only exact true selects staging; otherwise ordinary mode |
| REACT_APP_STAGING_WORKFLOWS | Only synthetic-v1 with staging enables the existing capability-gated workflow |
| REACT_APP_DEMO_ONLY | Only exact true enables demo restrictions |
| REACT_APP_LOCAL_DEMO_REVIEWS | Only exact true selects the existing local demo review flow |
| REACT_APP_REVIEWS_MODE | Existing public/demo parser and unknown-value fallback are preserved |
| REACT_APP_ACTIVITY_LIMITS | Only exact true enables the existing UI |
| REACT_APP_REGISTRATION_ISOLATED | Any nonempty value except false retains the existing restrictive isolation |
| REACT_APP_BONUS_READ_ONLY | Only exact true participates in the existing multi-condition local exception |

NODE_ENV is fixed by build/serve/test, not copied from arbitrary public input. Public values are build-time values in static production output; container runtime environment changes do not rewrite an already-built site. The current application does not consume REACT_APP_BONUS_API_BASE or REACT_APP_GOOGLE_AUTH_ENABLED; they are not newly exposed.

Authentication, capability checks, registration, financial write denial and search allowlists remain in the existing source guards. This build migration does not authorize deployment or open admission gates.

## Synthetic development-browser qualification

The harness budget in ../scripts/browser-qualification-budget.cjs is separate
from application and R07 policies. Vite dev serves an ESM graph again for each
new document; a cumulative CRA bundle-oriented count is not a suitable bound.
A bounded preflight enumerates the static ESM closure and static asset paths.
Unknown runtime module paths still fail, including unresolved dynamic imports;
the static closure is not claimed to cover arbitrary dynamic execution.
For K known resource paths and D explicitly sequenced documents (K <= 512,
D <= 7), the HTTP ceiling is D * (2*K + 9): two GETs per resource, two GETs
and two OPTIONS per each of two fixed synthetic API paths, and one document.
At most D own-origin HMR handshakes are additionally allowed. All observations
are counted. Same-path/method repeats above two per document, extra documents,
unknown destinations/queries and mutation requests fail before the overall cap.
Graph retrieval has its own 512-request/32-MiB cap, plus four fixed startup/file-denial HTTP checks, and is reported separately;
it does not consume or disguise browser observations. Existing deadlines remain.
An invalid Fetch interception is expected only when its exact Network request
has a matching canceled ERR_ABORTED receipt; it is counted, never retried.
