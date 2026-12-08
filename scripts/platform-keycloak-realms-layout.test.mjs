/**
 * INT-169 — Keycloak realm import packaging (int / demo + apisix-gateway client).
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Keycloak realms Argo app and ConfigMap chart (INT-169)", async () => {
  const app = await readFile("deploy/argocd/platform/keycloak-realms.yaml", "utf8");
  assert.match(app, /sync-wave: "2"/);
  assert.match(app, /path: deploy\/charts\/keycloak-realms/);
  assert.match(app, /namespace: keycloak/);
  assert.match(app, /automated:/);

  const intRealm = await readFile(
    "deploy/charts/keycloak-realms/realms/int-realm.json",
    "utf8",
  );
  assert.match(intRealm, /"realm": "int"/);
  // INT-332 — Volt login theme + brand title above the form (AC-01 / INT-250).
  assert.match(intRealm, /"loginTheme": "intelligent"/);
  assert.match(
    intRealm,
    /"displayName": "INTELLIGENT Billing & Payment Login"/,
  );
  assert.match(intRealm, /"clientId": "apisix-gateway"/);
  assert.match(intRealm, /"clientId": "web"/);
  // INT-403 — docs playground client (password grant, not the web PKCE client).
  assert.match(intRealm, /"clientId": "docs"/);
  assert.match(intRealm, /"directAccessGrantsEnabled": true/);
  assert.match(intRealm, /intelligent\.docs\.blooo\.dev/);
  // INT-404 — realm brute-force detection for password grant / login spray.
  assert.match(intRealm, /"bruteForceProtected": true/);
  assert.match(intRealm, /"failureFactor": 5/);
  // INT-325 — no client secrets / UAT passwords in Git realm JSON.
  assert.equal(/"secret"\s*:/.test(intRealm), false);
  assert.equal(/Intelligent-UAT-2026!/.test(intRealm), false);
  assert.equal(/"credentials"\s*:/.test(intRealm), false);
  // INT-179 — community_id claim + billing roles for portal principal headers.
  assert.match(intRealm, /"claim.name": "community_id"/);
  assert.match(intRealm, /"name": "member"/);
  assert.match(intRealm, /"name": "operator"/);
  // INT-194 / INT-282 — UAT IdP users (human-readable logins) for portal smoke.
  assert.match(intRealm, /"username": "hugo\.petit"/);
  assert.match(intRealm, /"username": "sofia\.garcia"/);
  assert.match(intRealm, /"username": "paul\.nguyen"/);
  // INT-236 / INT-241 / INT-282 — S1 IdP users (community c0ffee00…).
  assert.match(intRealm, /"username": "lea\.martin"/);
  assert.match(intRealm, /"username": "thomas\.bernard"/);
  assert.match(intRealm, /"username": "claire\.dubois"/);
  assert.match(intRealm, /"username": "marie\.leroy"/);
  assert.match(intRealm, /"username": "hugo\.moreau"/);
  assert.match(intRealm, /c0ffee00-1234-4abc-8def-0123456789ab/);
  // INT-215 — AC-03 Keycloak Admin service account + realm-management roles.
  assert.match(intRealm, /"clientId": "participants-admin"/);
  assert.match(intRealm, /"serviceAccountClientId": "participants-admin"/);
  assert.match(intRealm, /"manage-users"/);
  // INT-287 — inter-module service JWT client + service realm role.
  assert.match(intRealm, /"clientId": "module-service"/);
  assert.match(intRealm, /"serviceAccountClientId": "module-service"/);
  assert.match(intRealm, /"name": "service"/);
  // INT-314 — in-cluster HTTP token mint (Cilium 100.64/10 vs sslRequired=external).
  assert.match(intRealm, /"sslRequired": "none"/);

  const demoRealm = await readFile(
    "deploy/charts/keycloak-realms/realms/demo-realm.json",
    "utf8",
  );
  assert.match(demoRealm, /"realm": "demo"/);
  assert.match(demoRealm, /"loginTheme": "intelligent"/);
  assert.match(
    demoRealm,
    /"displayName": "INTELLIGENT Billing & Payment Login"/,
  );
  assert.match(demoRealm, /"clientId": "apisix-gateway"/);
  assert.match(demoRealm, /"claim.name": "community_id"/);
  assert.match(demoRealm, /"clientId": "module-service"/);
  assert.match(demoRealm, /"serviceAccountClientId": "module-service"/);
});

test("Keycloak Volt login theme packaging (INT-332)", async () => {
  const props = await readFile(
    "deploy/charts/keycloak-realms/themes/intelligent/login/theme.properties",
    "utf8",
  );
  assert.match(props, /parent=keycloak\.v2/);
  assert.match(props, /styles=css\/login\.css/);

  const css = await readFile(
    "deploy/charts/keycloak-realms/themes/intelligent/login/resources/css/login.css",
    "utf8",
  );
  assert.match(css, /#0[Aa]0[Ff]0[Dd]/);
  assert.match(css, /#?[Cc]8[Ff]542/);
  assert.match(css, /Plus Jakarta Sans/);
  // Brand above form, centered — not PatternFly side header.
  assert.match(css, /flex-direction:\s*column\s*!important/);
  assert.match(css, /justify-content:\s*center/);

  const themeCm = await readFile(
    "deploy/charts/keycloak-realms/templates/theme-configmap.yaml",
    "utf8",
  );
  assert.match(themeCm, /name: keycloak-theme-intelligent/);
  assert.match(themeCm, /themes\/intelligent\/login\/theme\.properties/);
  assert.match(
    themeCm,
    /themes\/intelligent\/login\/resources\/css\/login\.css/,
  );
});

test("Members realm for R2M member sign-in and administration (INT-473)", async () => {
  const raw = await readFile(
    "deploy/charts/keycloak-realms/realms/members-realm.json",
    "utf8",
  );
  const realm = JSON.parse(raw);
  assert.equal(realm.realm, "members");
  assert.equal(realm.loginTheme, "intelligent");
  assert.equal(realm.registrationAllowed, false);
  assert.equal(/"secret"\s*:/.test(raw), false);
  assert.equal(/"credentials"\s*:/.test(raw), false);

  const client = (id) => realm.clients.find((c) => c.clientId === id);
  const ui = client("r2m-web");
  assert.equal(ui.publicClient, false);
  assert.equal(ui.standardFlowEnabled, true);
  assert.equal(ui.attributes["pkce.code.challenge.method"], "S256");
  assert.equal(ui.directAccessGrantsEnabled, false);
  assert.deepEqual(ui.redirectUris, [
    "https://intelligent.r2m.cloud/auth/keycloak/callback",
    "http://localhost:5173/auth/keycloak/callback",
    "http://127.0.0.1:5173/auth/keycloak/callback",
  ]);

  const admin = client("r2m-user-admin");
  assert.equal(admin.publicClient, false);
  assert.equal(admin.serviceAccountsEnabled, true);
  assert.equal(admin.standardFlowEnabled, false);
  assert.equal(admin.directAccessGrantsEnabled, false);

  const serviceUser = realm.users.find(
    (u) => u.serviceAccountClientId === "r2m-user-admin",
  );
  assert.deepEqual(Object.keys(serviceUser.clientRoles), ["realm-management"]);
  assert.deepEqual(serviceUser.clientRoles["realm-management"].sort(), [
    "manage-users",
    "query-users",
    "view-users",
  ]);
  assert.equal(serviceUser.realmRoles, undefined);

  const configmap = await readFile(
    "deploy/charts/keycloak-realms/templates/configmap.yaml",
    "utf8",
  );
  assert.match(configmap, /members-realm\.json: \|/);
  assert.match(configmap, /realms\/members-realm\.json/);
});
