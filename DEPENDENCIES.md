# Dependencies

Every dependency needs a row here before it enters `package.json` (HANDOFF.md rule 5). Versions are exact. `npm ci --ignore-scripts` installs them, so no install script of a dependency runs.

## In the bundle

These are the only packages that reach the user's browser.

| Package | Version | Licence | Why | Network code |
|---|---|---|---|---|
| preact | 11.1.0 | MIT | UI rendering. Chosen over React by bundle size (build task 1). The empty app is 5.1 kB gzip in total. React and React DOM alone are about 45 kB gzip. | None |
| xlsx (SheetJS Community Edition) | 0.20.3 | Apache-2.0 | XLSX import, in the import worker only. Installed from https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz, pinned by the sha512 in `package-lock.json`. Not the npm `xlsx@0.18.5`, which has CVE-2023-30533 and CVE-2024-22363. The ZIP directory is checked before SheetJS reads a file. | None |
| ajv | 8.20.0 | MIT | Only two small runtime helpers (`ajv/dist/runtime/ucs2length`, `ajv/dist/runtime/equal`) reach the bundle. They are imported by the standalone validators that `scripts/gen-schema.mjs` generates at build time. The app never compiles a schema at run time (ADR-0004 E1). The generated validators are 47 kB gzip. | None |
| @fontsource-variable/ibm-plex-sans | 5.3.0 | OFL-1.1 | The font of all text on screen. It replaced `@fontsource-variable/public-sans` in redesign phase 3, because the product owner picked direction B with IBM Plex Sans (`docs/ux/redesign-plan.md` Sec. 4.1). The package has no code. `src/main.tsx` imports its CSS, and Vite bundles its woff2 files next to the app. They load from `'self'`, so the CSP `font-src 'self'` and ADR-0004 do not change. The browser loads a file only when the page uses its characters. The row is in the same pull request as the change in `package.json` (rule 5). | None |

## Build and test only

| Package | Version | Licence | Why |
|---|---|---|---|
| vite | 8.3.5 | MIT | Build and preview server |
| typescript | 6.0.3 | Apache-2.0 | Type check. Not 7.x, because typescript-eslint 8.72 supports TypeScript below 6.1 only. `.github/dependabot.yml` ignores TypeScript 6.1 and later until typescript-eslint supports them. |
| vitest | 5.0.5 | MIT | Unit tests |
| fast-check | 4.10.2 | MIT | Property tests (SPEC.md Sec. 12.3) |
| @playwright/test | 1.64.1 | Apache-2.0 | Browser tests, header test, offline test |
| eslint | 10.13.0 | MIT | Lint, including the no-eval, no-HTML and no-network rules |
| @eslint/js | 10.0.1 | MIT | ESLint base rules |
| typescript-eslint | 8.72.1 | MIT | Type-aware lint rules |
| globals | 17.13.0 | MIT | Global names for ESLint (browser, service worker, Node) |
| @types/node | 24.19.2 | MIT | Node types for build scripts and tests. The major follows the Node runtime in `.nvmrc` (24), so Dependabot ignores major updates. |
| @vitest/browser-playwright | 5.0.5 | MIT | Runs `test/browser/` in Chromium, so the engine is checked in a real Web Worker (build task 3, done criterion 5) |
| json-schema-to-typescript | 16.0.0 | MIT | TypeScript types from the exchange schema (`npm run gen:schema`). It reads the vendored NIST schemas, never the network. |
| @axe-core/playwright | 4.14.0 | MPL-2.0 | WCAG 2.2 level A and AA check in the Playwright tests (build task 5, done criterion 3, `e2e/axe.ts`). It pulls `axe-core` 4.14.0 (MPL-2.0). Test only, never in the bundle. |
| @cyclonedx/cyclonedx-npm | 6.0.1 | Apache-2.0 | CycloneDX 1.6 SBOM on release. It pulls `libxmljs2` and `node-gyp` for XML output. We write JSON only, and `--ignore-scripts` means the native part is never built. |

## Overrides

`package.json` forces these versions under build and test tools, because the parent packages do not accept the fixed major versions yet. Both packages are ESM only. Node 22.12 and later load them with `require()`, and the parents use named exports only. Remove an override when its parents accept the fixed version.

| Package | Version | Licence | Why | Parents |
|---|---|---|---|---|
| minimatch | 11.0.1 | BlueOak-1.0.0 | Fixes GHSA-g3hv-75wg-m249, a DoS through glob patterns. Versions 7.0.0 to 11.0.0 have it. | eslint 10.13.0, @eslint/config-array 0.23.5, @typescript-eslint/typescript-estree 8.72.1, glob |
| glob | 14.0.2 | BlueOak-1.0.0 | Fixes GHSA-3g3m-2fjr-6pw4, an AbortSignal bypass. Versions 9.0.0 to 14.0.1 have it. The code path does not run, because `--ignore-scripts` keeps node-gyp off. | cacache 19.0.1, through make-fetch-happen, node-gyp, libxmljs2 and @cyclonedx/cyclonedx-npm |

## CI tools that are not npm packages

| Tool | Version | Licence | Why | Pin |
|---|---|---|---|---|
| oscal-cli (metaschema-framework) | 3.2.0 | CC0-1.0 | Validates the OSCAL POA&M exports (AT-4) | SHA-256 e001b353ee245da6f4ff0ad930c4dfaa88083c63243ca004bd5f5bcef44e8ec8 of the Maven Central zip. CI keeps the file in the Actions cache under a key with this SHA-256, and checks the SHA-256 on every run, also on a cache hit. |
| gitleaks | 8.30.1 | MIT | Scans every commit of every branch for secrets (`scripts/secret-scan.sh`). The script also finds archives by content, such as a saved Terraform plan without an extension. Offline, it sends nothing. | SHA-256 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb of the GitHub release tarball `gitleaks_8.30.1_linux_x64.tar.gz`. CI keeps the file in the Actions cache under a key with this SHA-256, and checks the SHA-256 on every run, also on a cache hit. |
| Terraform CLI (HashiCorp) | 1.17.2 | BUSL-1.1 | The CI job `terraform` runs `fmt -check`, `init -backend=false -lockfile=readonly` and `validate` in `infra/gcp/`. It has no GCP credentials and runs no plan and no apply. CI only, not distributed. Dependabot does not change this version. Change it by hand in `.github/workflows/ci.yml`. | SHA-256 e6f16b2f0b137ee5729caa8c4e79a3bae4ee261acd198a1fcfa8584a6296605b of `terraform_1.17.2_linux_amd64.zip`. setup-terraform checks it against SHA256SUMS and checks the HashiCorp signature of SHA256SUMS. |
| hashicorp/setup-terraform (GitHub Action) | 4.0.1 | MPL-2.0 | Installs the Terraform CLI for the CI job `terraform`. `terraform_wrapper: false`, so the steps call the binary directly. Dependabot updates it with the other actions. | Commit dfe3c3f87815947d99a8997f908cb6525fc44e9e |
| OSCAL POA&M JSON schema | 1.2.3 | Public domain (NIST) | Test-time schema check of the exports | SHA-256 f4fd94487408a9589954b5b92d88965c984d4f79b85365cc574b860898759437, in `test/fixtures/oscal/` |

## Docs checks (Python, CI only)

`tools/requirements-docs.txt` pins `jsonschema`, `referencing` and `numpy` and their dependencies with SHA-256 hashes for Python 3.12 on Linux x86_64. CI installs them with `--require-hashes`.

## Maintainer tools (not in CI)

| Tool | Version | Licence | Why |
|---|---|---|---|
| openpyxl | 3.1.5 | MIT | `tools/risklet_catalogue.py` reads `Risklet Risks.xlsx` of the product owner and writes `src/catalogue/risklet.json`. Run by hand when the catalogue changes. |

## Planned

None.
