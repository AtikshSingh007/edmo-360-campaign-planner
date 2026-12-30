import { drizzle, PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  pgClient?: ReturnType<typeof postgres>;
  pgUrl?: string;
};

export function getDb(): PostgresJsDatabase<typeof schema> | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  if (!globalForDb.pgClient || globalForDb.pgUrl !== url) {
    globalForDb.pgClient = postgres(url, { prepare: false });
    globalForDb.pgUrl = url;
  }

  return drizzle(globalForDb.pgClient, { schema });
}
