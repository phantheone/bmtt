#!/usr/bin/env node
/**
 * BMT Lifeprint — Supabase readiness check (Demo 2 helper)
 *
 * Usage:  npm run db:check
 *
 * Reads .env.local, then verifies:
 *   1. Supabase URL + keys are present and accepted.
 *   2. Tables (services, barbers, bookings, blocked_slots) exist.
 *   3. The create_booking_hold RPC exists.
 *   4. Seeded data is readable with the server key.
 *   5. RLS blocks anonymous access to bookings.
 *
 * Never prints secret values. Exits non-zero if anything is missing.
 */

import fs from "node:fs";
import path from "node:path";

const envPath = path.join(process.cwd(), ".env.local");
const fileEnv = {};

if (fs.existsSync(envPath)) {
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    fileEnv[key] = value;
  }
}

const get = (key) => fileEnv[key] ?? process.env[key] ?? "";

const mode = get("NEXT_PUBLIC_APP_MODE") || "demo";
const url = get("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
const anonKey = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const secretKey = get("SUPABASE_SERVICE_ROLE_KEY");

function mask(key, prefixLen = 10) {
  if (!key) return "MISSING";
  return `${key.slice(0, prefixLen)}… (${key.length} chars)`;
}

const results = [];
function record(ok, label, detail = "") {
  results.push({ ok, label, detail });
  console.log(`  [${ok ? "PASS" : "FAIL"}] ${label}${detail ? ` — ${detail}` : ""}`);
}

async function request(pathname, headers) {
  try {
    const res = await fetch(`${url}${pathname}`, {
      headers,
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON response
    }
    return { status: res.status, json, text };
  } catch (error) {
    return { status: 0, json: null, text: error instanceof Error ? error.message : String(error) };
  }
}

console.log("\nBMT Lifeprint — Supabase Readiness Check");
console.log("========================================");
console.log(`  .env.local           : ${fs.existsSync(envPath) ? "found" : "NOT FOUND"}`);
console.log(`  NEXT_PUBLIC_APP_MODE : ${mode}`);
console.log(`  Supabase URL         : ${url || "MISSING"}`);
console.log(`  Anon (publishable)   : ${mask(anonKey, 15)}`);
console.log(`  Server (secret)      : ${mask(secretKey, 10)}`);
console.log("");

if (!url || !anonKey || !secretKey) {
  console.log("  [FAIL] Supabase environment variables are incomplete in .env.local.");
  process.exit(1);
}

const serviceHeaders = { apikey: secretKey, Authorization: `Bearer ${secretKey}` };
const anonHeaders = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };

// 1. OpenAPI root: lists tables + RPCs exposed by PostgREST.
const openapi = await request("/rest/v1/", serviceHeaders);
if (openapi.status !== 200 || !openapi.json?.paths) {
  record(
    false,
    "Secrets accepted by Supabase REST API",
    `HTTP ${openapi.status} ${openapi.text.slice(0, 140)}`
  );
  console.log("\nCheck NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.");
  process.exit(1);
}
record(true, "Secrets accepted by Supabase REST API", "HTTP 200");

const paths = openapi.json.paths;
const tables = ["services", "barbers", "bookings", "blocked_slots"];
const missingTables = tables.filter((t) => !paths[`/${t}`]);
for (const table of tables) {
  record(!missingTables.includes(table), `Table public.${table}`, missingTables.includes(table) ? "not found" : "present");
}
const hasRpc = Boolean(paths["/rpc/create_booking_hold"]);
record(hasRpc, "RPC create_booking_hold(...)", hasRpc ? "present" : "not found");

if (missingTables.length > 0 || !hasRpc) {
  console.log("\nNEXT STEP: paste supabase/schema.sql into the Supabase SQL Editor and click Run,");
  console.log("then run `npm run db:check` again. (The app stays on the local demo DB until");
  console.log("NEXT_PUBLIC_APP_MODE=live is set in .env.local.)\n");
  process.exit(1);
}

// 2. Seeded data via server key.
const services = await request("/rest/v1/services?select=id,name,is_active&order=sort_order.asc", serviceHeaders);
const serviceIds = Array.isArray(services.json) ? services.json.map((s) => s.id) : [];
const expectedServices = ["normal-haircut", "freestyle-cut", "braiding-color", "wedding-home"];
const seededOk = services.status === 200 && expectedServices.every((id) => serviceIds.includes(id));
record(seededOk, "Seeded services readable (server key)", seededOk ? serviceIds.join(", ") : `HTTP ${services.status}`);

const barbers = await request("/rest/v1/barbers?select=id,slug", serviceHeaders);
const hasLeadBarber =
  barbers.status === 200 && Array.isArray(barbers.json) && barbers.json.some((b) => b.slug === "bmt-lead");
record(hasLeadBarber, "Default barber row (bmt-lead)", hasLeadBarber ? "present" : `HTTP ${barbers.status}`);

const bookings = await request("/rest/v1/bookings?select=id&limit=1", serviceHeaders);
record(bookings.status === 200, "Bookings readable (server key)", `HTTP ${bookings.status}`);

// 3. RLS: catalog public-read works; bookings must NOT be readable by the anon key.
const anonServices = await request("/rest/v1/services?select=id&limit=5", anonHeaders);
record(anonServices.status === 200, "Anonymous catalog read allowed (RLS policy)", `HTTP ${anonServices.status}`);

const anonBookings = await request("/rest/v1/bookings?select=id&limit=1", anonHeaders);
const anonBlocked = anonBookings.status === 401 || anonBookings.status === 403;
record(anonBlocked, "Anonymous bookings read blocked (RLS)", `HTTP ${anonBookings.status}`);

const failed = results.filter((r) => !r.ok);
console.log("");
if (failed.length > 0) {
  console.log(`Result: ${failed.length} check(s) failed. Review the FAIL lines above.\n`);
  process.exit(1);
}

console.log("Result: Supabase is READY for live mode. ✓\n");
if (mode !== "live") {
  console.log("The database checks passed, but NEXT_PUBLIC_APP_MODE is still not \"live\".");
  console.log("Open .env.local, set  NEXT_PUBLIC_APP_MODE=live  and restart `npm run dev`.");
  console.log("The header pills will switch to  SUPABASE LIVE  +  RAZORPAY TEST.\n");
} else {
  console.log("NEXT_PUBLIC_APP_MODE=live — the app is using Supabase. Restart the dev server if you");
  console.log("changed .env.local recently, then confirm the header pill reads SUPABASE LIVE.\n");
}
