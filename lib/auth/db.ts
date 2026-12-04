import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import type { D1Database } from "@/cloudflare-env";
import * as schema from "./schema";

let testDatabase: D1Database | null = null;

/** Tests only: run auth queries against this database instead of the request's binding. */
export function useAuthDatabaseForTests(db: D1Database | null) {
  testDatabase = db;
}

function binding(): D1Database {
  if (testDatabase) return testDatabase;
  const { env } = getCloudflareContext();
  if (!env.JOB_BOARD) throw new Error("JOB_BOARD binding unavailable");
  return env.JOB_BOARD;
}

// The D1 binding only exists inside a request, but better-auth is configured once at module
// load. This stand-in resolves the binding on every call, so `authDb` (and `auth`) can be
// module-level constants.
const lazyD1 = new Proxy({} as D1Database, {
  get(_target, prop) {
    const db = binding();
    const value = Reflect.get(db, prop);
    return typeof value === "function" ? value.bind(db) : value;
  },
});

export const authDb = drizzle(lazyD1, { schema });
export { schema as authSchema };
