CREATE EXTENSION IF NOT EXISTS "pgcrypto";--> statement-breakpoint
CREATE TABLE "badges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operator_id" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "badges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "badges" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operator_id" uuid NOT NULL,
	"badge_id" uuid NOT NULL,
	"machine_id" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entitlements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "entitlements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "machine_bindings" (
	"external_machine_code" text PRIMARY KEY NOT NULL,
	"operator_id" uuid NOT NULL,
	"machine_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "machine_bindings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "machine_bindings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "machines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operator_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "machines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "machines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "operators" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "operators" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "operators" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operator_id" uuid NOT NULL,
	"machine_id" uuid NOT NULL,
	"badge_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_minor" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vends_operator_idempotency_key_unique" UNIQUE("operator_id","idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "vends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vends" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "badges" ADD CONSTRAINT "badges_operator_id_operators_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."operators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_operator_id_operators_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."operators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_badge_id_badges_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badges"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "machine_bindings" ADD CONSTRAINT "machine_bindings_operator_id_operators_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."operators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "machine_bindings" ADD CONSTRAINT "machine_bindings_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "machines" ADD CONSTRAINT "machines_operator_id_operators_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."operators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vends" ADD CONSTRAINT "vends_operator_id_operators_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."operators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vends" ADD CONSTRAINT "vends_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vends" ADD CONSTRAINT "vends_badge_id_badges_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badges"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "badges_tenant_isolation" ON "badges" AS PERMISSIVE FOR ALL TO public USING (operator_id = current_setting('app.current_operator_id', true)::uuid) WITH CHECK (operator_id = current_setting('app.current_operator_id', true)::uuid);--> statement-breakpoint
CREATE POLICY "entitlements_tenant_isolation" ON "entitlements" AS PERMISSIVE FOR ALL TO public USING (operator_id = current_setting('app.current_operator_id', true)::uuid) WITH CHECK (operator_id = current_setting('app.current_operator_id', true)::uuid);--> statement-breakpoint
CREATE POLICY "machine_bindings_tenant_isolation" ON "machine_bindings" AS PERMISSIVE FOR ALL TO public USING (operator_id = current_setting('app.current_operator_id', true)::uuid) WITH CHECK (operator_id = current_setting('app.current_operator_id', true)::uuid);--> statement-breakpoint
CREATE POLICY "machines_tenant_isolation" ON "machines" AS PERMISSIVE FOR ALL TO public USING (operator_id = current_setting('app.current_operator_id', true)::uuid) WITH CHECK (operator_id = current_setting('app.current_operator_id', true)::uuid);--> statement-breakpoint
CREATE POLICY "operators_tenant_isolation" ON "operators" AS PERMISSIVE FOR ALL TO public USING (id = current_setting('app.current_operator_id', true)::uuid) WITH CHECK (id = current_setting('app.current_operator_id', true)::uuid);--> statement-breakpoint
CREATE POLICY "vends_tenant_isolation" ON "vends" AS PERMISSIVE FOR ALL TO public USING (operator_id = current_setting('app.current_operator_id', true)::uuid) WITH CHECK (operator_id = current_setting('app.current_operator_id', true)::uuid);
--> statement-breakpoint