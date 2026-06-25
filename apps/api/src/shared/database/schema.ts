import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const operatorScope = sql`operator_id = current_setting('app.current_operator_id', true)::uuid`;

export const operators = pgTable(
  "operators",
  {
    id: uuid("id").primaryKey().defaultRandom(),
  },
  () => [
    pgPolicy("operators_tenant_isolation", {
      for: "all",
      using: sql`id = current_setting('app.current_operator_id', true)::uuid`,
      withCheck: sql`id = current_setting('app.current_operator_id', true)::uuid`,
    }),
  ],
).enableRLS();

export const machines = pgTable(
  "machines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    operatorId: uuid("operator_id").notNull().references(() => operators.id),
  },
  () => [
    pgPolicy("machines_tenant_isolation", {
      for: "all",
      using: operatorScope,
      withCheck: operatorScope,
    }),
  ],
).enableRLS();

export const badges = pgTable(
  "badges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    operatorId: uuid("operator_id").notNull().references(() => operators.id),
    active: boolean("active").notNull().default(true),
  },
  () => [
    pgPolicy("badges_tenant_isolation", {
      for: "all",
      using: operatorScope,
      withCheck: operatorScope,
    }),
  ],
).enableRLS();

export const entitlements = pgTable(
  "entitlements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    operatorId: uuid("operator_id").notNull().references(() => operators.id),
    badgeId: uuid("badge_id").notNull().references(() => badges.id),
    machineId: uuid("machine_id").notNull().references(() => machines.id),
    active: boolean("active").notNull().default(true),
  },
  (table) => [
    index("entitlements_operator_badge_machine_idx").on(
      table.operatorId,
      table.badgeId,
      table.machineId,
    ),
    pgPolicy("entitlements_tenant_isolation", {
      for: "all",
      using: operatorScope,
      withCheck: operatorScope,
    }),
  ],
).enableRLS();

export const vends = pgTable(
  "vends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    operatorId: uuid("operator_id").notNull().references(() => operators.id),
    machineId: uuid("machine_id").notNull().references(() => machines.id),
    badgeId: uuid("badge_id").notNull().references(() => badges.id),
    quantity: integer("quantity").notNull(),
    unitPriceMinor: integer("unit_price_minor").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("vends_operator_idempotency_key_unique").on(table.operatorId, table.idempotencyKey),
    pgPolicy("vends_tenant_isolation", {
      for: "all",
      using: operatorScope,
      withCheck: operatorScope,
    }),
  ],
).enableRLS();

export const machineBindings = pgTable(
  "machine_bindings",
  {
    machineCode: text("external_machine_code").primaryKey(),
    operatorId: uuid("operator_id").notNull().references(() => operators.id),
    machineId: uuid("machine_id").notNull().references(() => machines.id),
  },
  () => [
    pgPolicy("machine_bindings_tenant_isolation", {
      for: "all",
      using: operatorScope,
      withCheck: operatorScope,
    }),
  ],
).enableRLS();

export const schema = {
  operators,
  machines,
  badges,
  entitlements,
  vends,
  machineBindings,
};
