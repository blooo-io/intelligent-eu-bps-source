---
title: Billing & Payment Service — Technical architecture
view: technical
iteration: 4
status: revised
version: "2.0"
date: 2026-11-25
baseline: 03-application-architecture.md v2.0 (revised 2026-11-25); 02 logical
  v2.0; 01 functional v2.0; requirements v6.1
---
# Billing & Payment Service: technical architecture

> **View 4 of 5** (functional → logical → application → **technical** → physical, see [README](README.md)).
> This view chooses the technologies that implement the application components AC-02 … AC-15 (AC-01 withdrawn, INT-455). It is built **one topic at a time**: options, then recommendation, then decision.
> Status: **in progress**. §3 records the decisions as they are taken.

## 1. Technical principles

| # | Principle | Source |
|---|---|---|
| TP-1 | **Reuse before build.** Rely as much as possible on existing open-source frameworks and products, used as accelerators, so that custom code is kept to the business logic that is specific to INTELLIGENT. | 2026-10-07 |
| TP-2 | **Permissive licences only: MIT or Apache-2.0** for every component we embed, link or ship, consistent with the Apache-2.0 publication of the service (NFR-012) and with no GPL code linked. AGPL, SSPL, BSL and similar licences are excluded. A copyleft tool that only runs as a separate, unmodified service is flagged and needs an explicit decision. | 2026-10-07; NFR-012 |
| TP-3 | **Kubernetes-native.** Every module is a container. Prefer components with an official Helm chart or operator. | AD-2 |
| TP-4 | **EU hosting and data minimisation** in every product choice: no personal data sent to services outside the EU/adequacy area. | NFR-002 |
| TP-5 | **Adapters for every external system; EWDS adapters real and env-selected (mock default); Stripe test or live per community.** | A8, A10.1 |
| TP-6 | **Licence check by local `git clone`** of each candidate. The result is recorded in §4 with date and commit date. | brain rule 9 |
| TP-7 | **Single master per data item.** Billing masters statements, invoices (number, PDF, status), payment and payout records. Stripe masters connected accounts, KYC evidence and the execution of charges and payouts; billing stores Stripe ids + a webhook-fed status cache. | 2026-10-07; v2.0 / A6 |
| TP-8 | **API-first, contract-first.** Every interface is described by a versioned contract **before** it is implemented: OpenAPI 3.1 for REST, AsyncAPI 3 for domain events and the EWDS command channel, and JSON Schema for **EWDS record schemas and the command channel**. There is no public REST `/v1` and no reference client (INT-455); the external surface is EWDS records + command channel + Stripe webhooks, and internal APIs use `/internal/v1/...` (A7). | 2026-10-07; A7 |

## 2. Reuse map: what can replace custom code

For each application component, the existing open-source building blocks (all MIT or Apache-2.0, verified in §4) and what would remain custom.

| Component | Candidate accelerators | What stays custom | Reuse potential |
|---|---|---|---|
| ~~AC-01 Web app~~ | ~~Refine / react-admin for the reference client (`apps/web`)~~ **Withdrawn (INT-455).** Stripe-hosted onboarding, Checkout and Identity pages are used from the R2M UI via PSP handoff URLs | — | — |
| AC-02 API gateway | **Apache APISIX** (Apache-2.0), **Kong OSS** (Apache-2.0), **Envoy Gateway** (Apache-2.0) or **Traefik** (MIT) + **oauth2-proxy** (MIT); OpenAPI from the framework | Route and role configuration | Very high (no code) |
| AC-03 Participants | Framework CRUD (no Keycloak admin API in BPS; member accounts are R2M-owned, INT-463) | Registry, readiness rules, CSV import | Medium |
| AC-04 Trade intake | Stripe/HTTP clients; EWDS client patterns from the GSY/EWAG repos | Window querying, deduplication, attribution, completeness | Low (core logic) |
| AC-05 Settlement | **Formance Ledger** (MIT) or **TigerBeetle** (Apache-2.0) for the immutable double-entry ledger and the carry-forward balances | Pair computation, netting, threshold, FX and VAT rules | Medium |
| AC-06 Invoicing | **In-house PDF with pdf-lib (MIT)**, stored in the invoicing database; legal number sequential per producer, owned by billing; e-mail by AC-11 (A6) | Mapping a pair settlement to an invoice; self-billing mention; numbering; PDF layout | Medium |
| AC-07 Payments | **stripe-node / stripe-java** (MIT); Stripe Connect, Identity, hosted onboarding, webhooks | Readiness sync, failure categorisation | High |
| AC-08 Reconciliation | SQL over read models | Matching rules | Low |
| AC-09 Reporting & exports | Read models in the database; optionally a BI tool (see §5, Grafana is AGPL) | Report queries, KPI export format | Medium |
| AC-10 Publication | **Transactional outbox library** (framework-native, **Debezium** (Apache-2.0), **Eventuate Tram** (Apache-2.0) or **Watermill** (MIT)); JSON Schema validators | Mapping to `billingInvoice` / `billingPayment` | High |
| AC-11 Notification | **Billing templates**; **Mailpit** (MIT) locally; a templating library | Invitation, invoice PDF e-mail, reminders, failure templates | High |
| AC-12 Compliance | Stripe deletion API; database audit features (IdP erasure delegated to R2M, INT-463) | DSAR orchestration, retention rules | Medium |
| AC-13 Reference data | Simple HTTP client to the ECB feed | Rate storage | Low effort anyway |
| AC-14 Scheduler | **Temporal** (MIT): durable workflows, timers and retries for runs, **payout gating and auto payouts**, and DSAR sagas. Alternatively **Kubernetes CronJobs** + **Quartz** (Apache-2.0) | Job definitions | High |
| Event transport | **NATS JetStream** (Apache-2.0) | — | Very high (no code) |
| Database | **PostgreSQL** (PostgreSQL licence, permissive) on **CloudNativePG** (Apache-2.0) | Schemas | Very high |
| Observability | **OpenTelemetry Collector** (Apache-2.0), **Prometheus** (Apache-2.0); dashboard tool to choose (§5) | Dashboards | Very high |
| CI/CD and GitOps | **Argo CD** (Apache-2.0), Helm; **KEDA** (Apache-2.0) for scaling if needed | Pipelines | Very high |
| Policy (optional) | **OPA** (Apache-2.0) for fine-grained authorisation | Policies | Optional |

**Excluded by TP-2:** **Lago** (open-source billing, AGPL-3.0). **Kill Bill** (Apache-2.0) was considered but is built for subscription and usage billing of a single merchant. It does not fit the P2P model where invoices are issued per consumer→producer pair in the producer's name.

## 3. Decisions (filled in topic by topic)

| # | Topic | Decision | Date |
|---|---|---|---|
| TD-1 | Reuse strategy and licences | TP-1 / TP-2 adopted. Explicit TP-2 exceptions for separate unmodified services: OpenBao (MPL-2.0, TD-9), SonarQube Community Build (INT-292), and DDHub Client Gateway (GPL-3.0, INT-308 / NFR-017) | 2026-10-07; INT-292 2026-10-22; INT-308 2026-10-23 |
| TD-2 | Invoicing engine | **In-house PDF with pdf-lib (MIT)**, stored in the invoicing database; legal number sequential per producer, owned by billing; e-mail by AC-11 (A6). Self-billing mention, trade summary and ECB rate are rendered on the billing PDF | 2026-10-07; A6 / INT-428 2026-11-24 |
| TD-3 | Workflow and scheduling | **Temporal** (MIT; TypeScript SDK and Helm charts MIT) for all time-based jobs, billing runs, **payout gating and auto payouts**, and multi-step sagas (DSAR propagation, retries). It implements AC-14 | 2026-10-07 |
| TD-4 | Back-end language and framework | **TypeScript + NestJS** (MIT) (NestJS 12) for the 12 NestJS services (AC-03…AC-14), with stripe-node (MIT), Temporal TS SDK (MIT), OpenAPI contracts written first (TD-13), with express-openapi-validator (MIT) as the **target** runtime validator (not in CI today, see TD-13) and OpenTelemetry JS (Apache-2.0). A shared module template covers health, configuration, outbox, idempotent consumers and telemetry | 2026-10-07 |
| TD-5 | Front-end framework | ~~**Refine** (MIT), React, MIT UI kit, OIDC auth provider and REST data provider on the public API — `apps/web` = reference client~~ **Withdrawn (INT-455).** No Blooo front-end; the project UI (R2M) integrates through EWDS | 2026-10-07; INT-455 |
| TD-6 | Data and database | **Single master per data item (TP-7):** Billing masters statements, invoices (number, PDF, status), payments and payouts. Stripe masters Connect accounts, KYC evidence, charge and payout execution; we store Stripe ids and a webhook-fed status cache only. **PostgreSQL** on **CloudNativePG** (Apache-2.0), **one database and one user per module**, holds mastered data (including invoice PDFs in AC-06). Calculation tables are append-only. | 2026-10-07; v2.0 |
| TD-7 | Event transport and outbox | **NATS JetStream** (Apache-2.0; NACK operator Apache-2.0) as the event channel. **Debezium Server** (Apache-2.0) reads each module's outbox table (PostgreSQL CDC) and publishes to JetStream, so there is no custom relay code. Consumers are idempotent (module template) | 2026-10-07 |
| TD-8 | API gateway | **Apache APISIX** (Apache-2.0) + APISIX Ingress Controller (Apache-2.0): openid-connect plugin (Keycloak), routing, rate limiting, CORS, public OpenAPI | 2026-10-07 |
| TD-9 | Secrets and certificates | **External Secrets Operator** (Apache-2.0) syncs Kubernetes secrets from **OpenBao** (MPL-2.0). OpenBao is accepted as an exception to TP-2: it is deployed as a separate, unmodified service and never linked into our code. ESO keeps the secret backend replaceable later (cloud KMS, another vault). TLS certificates come from **cert-manager** (Apache-2.0) | 2026-10-07 |
| TD-10 | Observability | **100 % Apache-2.0 stack:** OpenTelemetry (collector + JS SDK), Prometheus (+ kube-prometheus), Jaeger (traces), VictoriaLogs (logs), Perses (dashboards). The Grafana stack (AGPL) is not used | 2026-10-07 |
| TD-11 | CI/CD and Kubernetes packaging | **GitHub Actions** for CI (tests, build, Trivy scan (Apache-2.0), gitleaks (MIT)); **one Helm chart per module, orchestrated with helmfile** (MIT); **Argo CD** (Apache-2.0) for GitOps deployment. Dependabot for dependencies (Renovate is AGPL) | 2026-10-07 |
| TD-12 | Local development environment | **k3d** (MIT) local cluster with the same charts as the target, deployed with helmfile; **Tilt** (Apache-2.0) for live reload; **Stripe CLI** (Apache-2.0) to forward Stripe test webhooks; **Mailpit** (MIT) as mail catcher; mock suite AC-15 | 2026-10-07 |
| TD-13 | API contract-first tooling | Contracts: **OpenAPI 3.1** (REST, public and internal) and **AsyncAPI 3** (events **and EWDS command channel**), in `contracts/`. Lint with **Spectral** (Apache-2.0) and **Redocly CLI** (MIT). **In CI today:** Spectral, Redocly, AsyncAPI CLI and EWDS JSON-schema validation; **Prism** (Apache-2.0) and **openapi-typescript** (MIT) are available for module consumers. **Target, not in CI yet:** breaking-change detection with **oasdiff** (Apache-2.0), typed clients with **Orval** (MIT), runtime validation in NestJS with **express-openapi-validator** (MIT), contract tests with **Schemathesis** (MIT) | 2026-10-07 |

### 3.1 Technology map per application component

| Component | Technologies |
|---|---|
| ~~AC-01 Web app~~ | **Withdrawn (INT-455)** |
| AC-02 API gateway | APISIX + openid-connect plugin, APISIX Ingress Controller |
| AC-03 … AC-13 services | NestJS (TypeScript), PostgreSQL (own database), outbox → Debezium Server → NATS JetStream, OpenTelemetry |
| AC-06 Invoicing | + pdf-lib (MIT) for invoice PDF |
| AC-07 Payments | + stripe-node, Stripe Connect, Identity, webhooks (test or live per community) |
| AC-03 Participants | (no Keycloak admin REST API after INT-463) |
| AC-14 Scheduler | Temporal (workflows and timers), TypeScript workers |
| AC-15 Mock suite | NestJS mock services + fixtures; Stripe test mode is real |
| Mock CGW (`services/mock-cgw`) | `dev` EWDS transport (INT-454), `MARKET_ADAPTER=mock` |
| Platform | Keycloak, Temporal, NATS JetStream, CloudNativePG, Debezium Server, ESO + OpenBao, cert-manager, OTel + Prometheus + Jaeger + VictoriaLogs + Perses, Argo CD |

### 3.2 Consequences to track
- **TP-7, single master (done in v2.0 / A6):** Billing masters statements, invoices (number, PDF, status) and payment/payout records; Stripe masters connected accounts, KYC evidence and charge/payout execution. REQ-039 and REQ-042 are implemented by AC-06 / AC-11.
- **12 NestJS services (AC-03…AC-14):** the shared module template and the helmfile layout are the first implementation deliverables.

### 3.3 Contract-first workflow

1. **Design.** The API change is written in `contracts/openapi/*.yaml` (or `contracts/asyncapi/*.yaml` for events and EWDS commands), linted with Spectral and Redocly, and reviewed in a pull request.
2. **Mock.** Prism serves the contract immediately, so dependent modules can work before the implementation exists.
3. **Generate.** openapi-typescript produces the server-side types, and Orval (target) the typed clients for module-to-module calls.
4. **Implement.** The NestJS module implements the contract. express-openapi-validator (target) is intended to reject any request or response that does not match it.
5. **Verify in CI.** **Today:** Spectral, Redocly, AsyncAPI CLI and EWDS JSON-schema validation run on every pull request; Redocly publishes the internal API documentation. **Target (not in CI yet):** Schemathesis contract tests against the running module, and oasdiff blocking unannounced breaking changes, which would require a new `/v2` version.

## 4. Licence verification (local git clones, 2026-10-07)

| Project | Licence | Last commit | Status under TP-2 |
|---|---|---|---|
| Keycloak | Apache-2.0 | 2026-10-07 | OK |
| Temporal | MIT | 2026-10-07 | OK |
| NATS server | Apache-2.0 | 2026-10-07 | OK |
| Apache APISIX | Apache-2.0 | 2026-09-28 | OK |
| Kong (OSS repo) | Apache-2.0 | 2026-09-28 | OK (enterprise features not in the repo) |
| Envoy Gateway | Apache-2.0 | 2026-10-07 | OK |
| Traefik | MIT | 2026-10-06 | OK |
| oauth2-proxy | MIT | 2026-10-01 | OK |
| pdf-lib | MIT | 2026-11-25 | OK |
| Gotenberg | MIT | 2026-10-05 | OK (not used; AC-06 uses pdf-lib) |
| Mailpit | MIT | 2026-10-07 | OK |
| Debezium | Apache-2.0 | 2026-10-07 | OK |
| Eventuate Tram core | Apache-2.0 | 2026-08-28 | OK |
| Watermill | MIT | 2026-08-25 | OK |
| Spring Boot / Spring Modulith | Apache-2.0 | 2026-10-07 / 2026-10-02 | OK |
| Quarkus | Apache-2.0 | 2026-10-07 | OK |
| NestJS | MIT | 2026-10-02 | OK |
| FastAPI | MIT | 2026-10-06 | OK |
| stripe-node / stripe-java | MIT | 2026-09-30 | OK |
| Formance Ledger | MIT | 2026-10-05 | OK |
| TigerBeetle | Apache-2.0 | 2026-10-06 | OK |
| OpenMeter | Apache-2.0 | 2026-10-07 | OK (metering; not needed so far) |
| Hyperswitch | Apache-2.0 | 2026-10-07 | OK (payment orchestrator; overkill with Stripe only) |
| Kill Bill | Apache-2.0 | 2026-10-05 | OK, but poor functional fit |
| Refine / react-admin | MIT | 2026-09-10 / 2026-10-02 | OK |
| Prometheus | Apache-2.0 | 2026-10-07 | OK |
| OpenTelemetry Collector | Apache-2.0 | 2026-10-06 | OK |
| Quartz | Apache-2.0 | 2026-09-28 | OK |
| CloudNativePG | Apache-2.0 | 2026-10-07 | OK |
| Argo CD | Apache-2.0 | 2026-10-07 | OK |
| KEDA | Apache-2.0 | 2026-10-04 | OK |
| OPA | Apache-2.0 | 2026-10-07 | OK |
| External Secrets Operator | Apache-2.0 | 2026-10-06 | OK |
| OpenBao | MPL-2.0 | 2026-10-05 | **Accepted exception** (separate unmodified service, TD-9) |
| HashiCorp Vault | BUSL-1.1 | 2026-10-07 | Excluded |
| SOPS | MPL-2.0 | 2026-09-21 | Not used |
| cert-manager | Apache-2.0 | 2026-10-05 | OK |
| Sealed Secrets | Apache-2.0 | 2026-10-01 | OK (not retained) |
| Jaeger | Apache-2.0 | 2026-10-07 | OK |
| VictoriaMetrics / VictoriaLogs | Apache-2.0 | 2026-10-06 | OK |
| Perses | Apache-2.0 | 2026-10-07 | OK |
| kube-prometheus | Apache-2.0 | 2026-09-24 | OK |
| Grafana Loki / Tempo | AGPL-3.0 | 2026-10-07 | Excluded |
| SigNoz / Infisical | MIT core + proprietary `ee/` | 2026-10-07 | Not used |
| APISIX Ingress Controller | Apache-2.0 | 2026-09-29 | OK |
| Debezium Server | Apache-2.0 | 2026-10-02 | OK |
| NATS NACK (JetStream operator) | Apache-2.0 | 2026-09-21 | OK |
| Temporal Helm charts / TypeScript SDK | MIT | 2026-10-07 / 2026-10-06 | OK |
| Ant Design / MUI | MIT | 2026-10-07 | OK |
| Tilt | Apache-2.0 | 2026-10-02 | OK |
| k3d | MIT | 2026-06-12 | OK |
| helmfile | MIT | 2026-10-06 | OK |
| Stripe CLI | Apache-2.0 | 2026-10-05 | OK |
| stripe-mock | MIT | 2026-09-29 | OK |
| testcontainers-node | MIT | 2026-10-06 | OK |
| @nestjs/swagger | MIT | 2026-09-30 | OK |
| OpenTelemetry JS | Apache-2.0 | 2026-10-07 | OK |
| Trivy | Apache-2.0 | 2026-10-07 | OK |
| gitleaks | MIT | 2026-07-22 | OK |
| Kyverno | Apache-2.0 | 2026-10-07 | OK (optional policies) |
| Renovate | AGPL-3.0 | 2026-10-07 | Excluded (Dependabot instead) |
| Spectral | Apache-2.0 | 2026-10-02 | OK |
| Prism | Apache-2.0 | 2026-09-29 | OK |
| Redocly CLI | MIT | 2026-10-07 | OK |
| oasdiff | Apache-2.0 | 2026-10-06 | OK |
| OpenAPI Generator | Apache-2.0 | 2026-10-08 | OK (alternative to Orval) |
| openapi-typescript | MIT | 2026-09-25 | OK |
| Orval | MIT | 2026-10-07 | OK |
| express-openapi-validator | MIT | 2026-08-07 | OK |
| Schemathesis | MIT | 2026-10-07 | OK |
| AsyncAPI CLI / Generator | Apache-2.0 | 2026-10-02 / 2026-10-05 | OK |
| **Lago** | **AGPL-3.0** | 2026-10-07 | **Excluded** |
| **Grafana** | **AGPL-3.0** | 2026-10-07 | **Flagged** (separate unmodified service only; decision needed) |
| **SonarQube Community Build** | SonarSource Community Build terms (not MIT/Apache-2.0) | 2026-10-22 | **Accepted exception** (INT-292): separate unmodified service via official Helm chart; never linked into Nest modules — same packaging pattern as OpenBao (TD-9) |
| **DDHub Client Gateway** (Energy Web) | GPL-3.0 (upstream LICENSE / GitHub; images `intelligent-canary`) | 2026-10-23 | **Accepted exception** (INT-308 / NFR-017): separate unmodified service (public images); Blooo Helm manifests only (upstream chart `1.3.0-ewc` typeorm init verb is incompatible with typeorm 0.3). Never linked into Nest modules — same packaging pattern as OpenBao (TD-9). Billing talks to it over HTTP only. |

Method: a shallow, sparse clone of each repository, then reading the top-level licence files only. Licences of nested sub-directories were not exhaustively checked; that full scan is to be done for the components actually retained.

## 5. Open topics
All decisions TD-1 … TD-13 are taken. The view was **validated on 2026-10-07** (v1.0).

Licence scanning in CI uses Trivy (Apache-2.0), the same scanner as the dependency and image vulnerability scan. Forbidden licences are GPL, LGPL, AGPL, SSPL, BUSL and Elastic. OpenBao (MPL-2.0) stays outside this repository.

Points left open, without blocking:
- service mesh for mTLS between pods (deferred);
- UI kit (Ant Design or MUI), to fix at implementation.

## 6. Technical diagrams

### 6.1 Runtime platform overview

```mermaid
%% elk %%
flowchart TB
  subgraph Edge[edge]
    APISIX[APISIX gateway + Ingress Controller]
  end
  subgraph Apps[apps]
    MODS[AC-03 ... AC-13 NestJS modules]
    TW[AC-14 Temporal workers - NestJS]
    MOCK[AC-15 Mock suite]
  end
  subgraph Platform[platform]
    KC[Keycloak]
    TMP[Temporal server]
    NATS[NATS JetStream]
    DBZ[Debezium Server]
    PG[(PostgreSQL - CloudNativePG, one DB per module)]
    ESO[External Secrets Operator]
    BAO[OpenBao]
    CM[cert-manager]
  end
  subgraph Obs[observability]
    OTEL[OTel Collector]
    PROM[Prometheus]
    JAE[Jaeger]
    VL[VictoriaLogs]
    PER[Perses]
  end
  subgraph Ext[external]
    STRIPE((Stripe test / live))
  end
  APISIX --> MODS
  APISIX -. JWKS .-> KC
  MODS --> PG
  MODS --> TMP
  TW --> TMP
  MODS --> MOCK
  PG -. CDC outbox .-> DBZ --> NATS
  NATS --> MODS
  MODS ==> STRIPE
  STRIPE == webhooks ==> APISIX
  ESO --> BAO
  MODS -. telemetry .-> OTEL
  OTEL --> PROM
  OTEL --> JAE
  OTEL --> VL
  PER --> PROM
```

### 6.2 ~~Request path (legacy reference client)~~ — Withdrawn (INT-455)

> **INT-455 / INT-463:** the public `/v1` path and the human OIDC flow below are historical. Members sign in on R2M; billing is reached only through EWDS commands. See §7 and [R2M Keycloak handoff](r2m-keycloak-handoff.md).

```mermaid
sequenceDiagram
  participant B as Browser (Refine)
  participant KC as Keycloak
  participant GW as APISIX
  participant M as NestJS module
  participant DB as PostgreSQL (module DB)
  participant ST as Stripe test/live
  B->>KC: OIDC Authorization Code + PKCE
  KC-->>B: access token (roles, community)
  B->>GW: GET /v1/me/invoices (Bearer)
  GW->>GW: openid-connect plugin, validate JWT via JWKS, rate limit
  GW->>M: forward with verified claims
  M->>M: guard: role and community scope (REQ-010, REQ-049)
  M->>DB: read references and read cache
  M->>DB: invoice PDF from AC-06
  M-->>B: response
```

### 6.3 Event path (transactional outbox)

```mermaid
%% elk %%
flowchart LR
  subgraph Producer[Producer module e.g. AC-06]
    TX[Business change + outbox row - same transaction]
  end
  TX --> WAL[(PostgreSQL WAL)]
  WAL --> DBZ[Debezium Server - outbox router]
  DBZ --> JS[NATS JetStream stream - per event type]
  JS --> C1[Consumer AC-10 Publication]
  JS --> C2[Consumer AC-11 Notification]
  JS --> C3[Consumer AC-09 Reporting]
  C1 --> DD[(processed-events table - dedupe on eventId)]
```

### 6.4 Stripe webhook path

```mermaid
sequenceDiagram
  participant ST as Stripe test/live
  participant GW as APISIX (public route, no OIDC, rate-limited)
  participant PAY as AC-07 Payments
  participant DB as Payments DB
  participant JS as NATS JetStream
  ST->>GW: POST /webhooks/payment-provider
  GW->>PAY: forward raw body
  PAY->>PAY: verify Stripe signature and timestamp tolerance
  PAY->>DB: insert ProviderEvent (unique event id) + outbox row
  PAY-->>ST: 200
  DB-->>JS: PaymentStatusChanged via Debezium
```

## 7. Security design

| Area                     | Design                                                                                                                                                                                                                                                                                                                                      | Requirements                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| User authentication      | **Member sign-in is owned by the project UI (R2M)** (INT-463): Authorization Code + PKCE against the Blooo-hosted Keycloak `members` realm (INT-473); R2M creates, invites and erases members through a scoped Admin API client limited to that realm ([handoff](r2m-keycloak-handoff.md)). Billing has no human OIDC relying party and no public `/v1` (INT-455); the end-user JWT never enters EWDS. Billing trusts the Billing CGW, the sender gateway DID allow-list and `actorId` (AC-10 three-layer authorization). BPS Keycloak is limited to `module-service` JWTs and ops UI login (Argo CD, Perses, Jaeger). The roles claim for service JWTs is configuration, not a Keycloak constant: a dot-path (default `realm_access.roles`) set by `OIDC_ROLE_CLAIM` on modules. | REQ-033–037, REQ-049, NFR-011, NFR-013 |
| Authorisation in modules | NestJS guards re-check role and community scope on every request, so a participant can only read their own data.                                                                                                                                                                                                                            | REQ-010                                |
| Service-to-service       | Internal APIs require a service token: a Keycloak client-credentials grant per module, validated by the module guard. Kubernetes **NetworkPolicies** use default deny and only allow the synchronous dependencies of 03 §2.2, plus NATS, PostgreSQL, Temporal and the OTel collector. A service mesh for mTLS between pods is **deferred**. | NFR-001                                |
| Secrets                  | ESO syncs Kubernetes secrets from OpenBao, with one path per module and per environment. They cover Stripe secret keys, the webhook signing secret and the Keycloak client secrets. Database credentials are generated by CloudNativePG. No secret is stored in Git or in container images (gitleaks in CI).                                | NFR-005, NFR-015                       |
| Transport security       | TLS at the edge (cert-manager certificates), TLS to PostgreSQL (CloudNativePG default), TLS to NATS. Stripe is called over HTTPS.                                                                                                                                                                                                           | NFR-001, NFR-015                       |
| Data at rest             | PostgreSQL volumes are encrypted by the storage layer (physical view). Personal data is limited to AC-03 profiles, AC-06 invoice party fields under legal retention, and AC-12 audit records; **invoice PDFs are held by AC-06 (encrypted volume, nl-ams, TP-7).**                                                                                              | NFR-001, NFR-002                       |
| Webhooks                 | Public route only for `/webhooks/payment-provider`, rate-limited. Stripe signature verification with timestamp tolerance. Idempotency on the Stripe event id. Raw body preserved by the gateway.                                                                                                                                            | NFR-015, REQ-016                       |
| Logs and telemetry       | Structured logs without personal data. The OTel Collector applies a redaction processor (e-mail, names, IBAN patterns). Traces carry only identifiers.                                                                                                                                                                                      | NFR-015, REQ-030                       |
| Audit                    | Every module emits `AuditableActionPerformed` for access to or changes of personal or payment data. AC-12 stores them append-only. Keycloak admin events are enabled.                                                                                                                                                                       | REQ-030                                |
| Supply chain             | Trivy scans images and dependencies; gitleaks detects secrets; Dependabot updates dependencies. Images run as non-root with a read-only filesystem and resource limits. These rules can optionally be enforced by Kyverno policies.                                                                                                         | NFR-005                                |
| Licences                 | Licence check at each new dependency (TP-2, TP-6). Trivy fails the CI job when a dependency uses an excluded licence (GPL, LGPL, AGPL, SSPL, BUSL, Elastic). OpenBao (MPL-2.0) is not a dependency of this repository.                                                                                                                          | NFR-012                                |

## 8. Sizing assumptions (V1, to confirm in the physical view)

| Item | Assumption |
|---|---|
| Communities | 4 pilots; virtual by default; live per community when enabled |
| Participants | ≤ 50 per community, about 200 in total |
| Trades | Upper bound 200 participants × 96 slots/day ≈ 20 000 trades/day, ≈ 600 000/month. Trade payloads are small (< 1 kB) |
| Invoices / payments | At most a few thousand per month (one per consumer→producer pair, after netting and the 5 € threshold) |
| Events | A few thousand per day besides trade ingestion. NATS JetStream with a single stream per event type is comfortably sized |
| Stripe | Test-mode API rate limits are lower than live; adapters use backoff and the Stripe idempotency keys |
| Application workloads | 12 NestJS services (including the Temporal workers) at 1 replica each in dev/test, ≈ 0.25 vCPU / 256–512 MB each |
| Platform workloads | Keycloak ≈ 1 GB; Temporal server + its database ≈ 1–2 GB; PostgreSQL 1 primary (+1 replica outside dev); NATS 1 node (dev) or 3 nodes (test/demo); Debezium Server ≈ 512 MB; observability ≈ 2–3 GB |
| Total per environment | ≈ 8 vCPU / 16–24 GB RAM / 100 GB storage (estimate) |
