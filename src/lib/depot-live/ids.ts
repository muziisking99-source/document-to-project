import { isDepotLive } from "@/lib/depot-live/mode";

/** Demo uses prefixed short ids; live uses real UUIDs so Postgres FKs accept them. */
export function depotId(prefix: string) {
  if (isDepotLive()) return crypto.randomUUID();
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function isDepotUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
