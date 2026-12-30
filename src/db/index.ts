import { drizzle, PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  pgClient?: ReturnType<typeof postgres>;
  pgUrl?: string;
  schemaReadyPromise?: Promise<void>;
};

export function getDb(): PostgresJsDatabase<typeof schema> | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  if (!globalForDb.pgClient || globalForDb.pgUrl !== url) {
    globalForDb.pgClient = postgres(url, { prepare: false });
    globalForDb.pgUrl = url;
    globalForDb.schemaReadyPromise = undefined;
  }

  return drizzle(globalForDb.pgClient, { schema });
}

export async function ensureDbSchema(): Promise<void> {
  if (!getDb() || !globalForDb.pgClient) return;
  if (!globalForDb.schemaReadyPromise) {
    const client = globalForDb.pgClient;
    globalForDb.schemaReadyPromise = (async () => {
      await client`
        CREATE TABLE IF NOT EXISTS "campaigns" (
          "id" text PRIMARY KEY NOT NULL,
          "status" text NOT NULL,
          "brief" jsonb,
          "recommendations" jsonb NOT NULL,
          "plan_approved_at" text,
          "plan_approved_by" text,
          "launch" jsonb,
          "generator_provider" text NOT NULL,
          "updated_at" text NOT NULL,
          "version" integer DEFAULT 1 NOT NULL
        )
      `;
      await client`
        CREATE TABLE IF NOT EXISTS "assets" (
          "id" text PRIMARY KEY NOT NULL,
          "campaign_id" text NOT NULL REFERENCES "campaigns"("id") ON DELETE cascade,
          "kind" text NOT NULL,
          "label" text NOT NULL,
          "status" text NOT NULL,
          "version" integer NOT NULL,
          "content" jsonb NOT NULL,
          "checks" jsonb NOT NULL,
          "provider_used" text NOT NULL,
          "approved_at" text,
          "approved_by" text,
          "updated_at" text NOT NULL
        )
      `;
      await client`
        CREATE TABLE IF NOT EXISTS "audit_log" (
          "id" text PRIMARY KEY NOT NULL,
          "timestamp" text NOT NULL,
          "user_id" text NOT NULL,
          "user_name" text NOT NULL,
          "user_email" text NOT NULL,
          "role" text NOT NULL,
          "action" text NOT NULL,
          "target" text NOT NULL,
          "details" text NOT NULL
        )
      `;
      await client`
        CREATE INDEX IF NOT EXISTS "audit_log_timestamp_idx" ON "audit_log" USING btree ("timestamp")
      `;
    })().catch((err) => {
      globalForDb.schemaReadyPromise = undefined;
      throw err;
    });
  }
  await globalForDb.schemaReadyPromise;
}
