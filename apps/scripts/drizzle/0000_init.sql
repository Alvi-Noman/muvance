CREATE TYPE "public"."angle_source" AS ENUM('generated', 'manual', 'considered');--> statement-breakpoint
CREATE TYPE "public"."angle_status" AS ENUM('idea', 'in_graphic_test', 'daily_winner', 'lost', 'in_video_test', 'winning_hook', 'video_lost', 'archived');--> statement-breakpoint
CREATE TYPE "public"."business_type" AS ENUM('problem_solving', 'lifestyle');--> statement-breakpoint
CREATE TYPE "public"."competition_level" AS ENUM('has_competition', 'no_competition');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('owner', 'strategist');--> statement-breakpoint
CREATE TYPE "public"."run_kind" AS ENUM('angles', 'dedupe', 'base', 'base_row', 'intros', 'variation');--> statement-breakpoint
CREATE TYPE "public"."stage" AS ENUM('TOF', 'MOF', 'BOF');--> statement-breakpoint
CREATE TYPE "public"."video_test_status" AS ENUM('draft', 'running', 'done');--> statement-breakpoint
CREATE TYPE "public"."week_day" AS ENUM('SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "angle" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"product_id" text NOT NULL,
	"generation_run_id" text,
	"source" "angle_source" NOT NULL,
	"name" text NOT NULL,
	"one_liner" text DEFAULT '' NOT NULL,
	"stage" "stage" DEFAULT 'TOF' NOT NULL,
	"hook_bn" text DEFAULT '' NOT NULL,
	"sub_headline_bn" text DEFAULT '' NOT NULL,
	"visual_idea" text DEFAULT '' NOT NULL,
	"proof_element" text,
	"cta_badge" text DEFAULT '' NOT NULL,
	"why_it_could_win" text DEFAULT '' NOT NULL,
	"status" "angle_status" DEFAULT 'idea' NOT NULL,
	"test_date" text,
	"spend_tk" real,
	"purchases" integer,
	"ctr" real,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "base" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"product_id" text NOT NULL,
	"version" integer NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"base_rows" jsonb NOT NULL,
	"outro_rows" jsonb NOT NULL,
	"est_duration_sec" integer DEFAULT 0 NOT NULL,
	"generation_run_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "generation_run" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"product_id" text,
	"user_id" text,
	"kind" "run_kind" NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(10, 6) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invite" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"email" text NOT NULL,
	"role" "role" DEFAULT 'strategist' NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invite_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "membership" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" "role" DEFAULT 'strategist' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"client_id" text NOT NULL,
	"name" text NOT NULL,
	"business_type" "business_type" DEFAULT 'problem_solving' NOT NULL,
	"competition_level" "competition_level" DEFAULT 'has_competition' NOT NULL,
	"price_offer" text DEFAULT '' NOT NULL,
	"what_it_does" text DEFAULT '' NOT NULL,
	"who_buys" text DEFAULT '' NOT NULL,
	"problems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"benefits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"delivery_payment" text DEFAULT '' NOT NULL,
	"cpa_cap_tk" integer,
	"proven_results" text DEFAULT '' NOT NULL,
	"real_reviews" text DEFAULT '' NOT NULL,
	"real_comments" text DEFAULT '' NOT NULL,
	"call_notes" text DEFAULT '' NOT NULL,
	"objections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expert_info" text DEFAULT '' NOT NULL,
	"return_policy" text DEFAULT '' NOT NULL,
	"combo_details" text DEFAULT '' NOT NULL,
	"offer_deadline" text DEFAULT '' NOT NULL,
	"restock_info" text DEFAULT '' NOT NULL,
	"milestone" text DEFAULT '' NOT NULL,
	"links" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "script_variation" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"product_id" text NOT NULL,
	"winning_script_id" text NOT NULL,
	"format_id" integer NOT NULL,
	"extra_inputs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"cast_location_props" text DEFAULT '' NOT NULL,
	"rows" jsonb NOT NULL,
	"est_duration_sec" integer DEFAULT 0 NOT NULL,
	"constraints" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"generation_run_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_test" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"product_id" text NOT NULL,
	"week_start" text NOT NULL,
	"base_id" text NOT NULL,
	"status" "video_test_status" DEFAULT 'draft' NOT NULL,
	"running_since" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_test_item" (
	"id" text PRIMARY KEY NOT NULL,
	"video_test_id" text NOT NULL,
	"angle_id" text NOT NULL,
	"hook_index" integer NOT NULL,
	"intro" jsonb,
	"ad_name" text NOT NULL,
	"spend_tk" real,
	"hook_rate_pct" real,
	"purchases" integer,
	"is_winner" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "winning_script" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"product_id" text NOT NULL,
	"video_test_item_id" text,
	"title" text NOT NULL,
	"full_script" jsonb NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"week_start_day" "week_day" DEFAULT 'SAT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "angle" ADD CONSTRAINT "angle_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "angle" ADD CONSTRAINT "angle_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "angle" ADD CONSTRAINT "angle_generation_run_id_generation_run_id_fk" FOREIGN KEY ("generation_run_id") REFERENCES "public"."generation_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "angle" ADD CONSTRAINT "angle_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "base" ADD CONSTRAINT "base_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "base" ADD CONSTRAINT "base_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "base" ADD CONSTRAINT "base_generation_run_id_generation_run_id_fk" FOREIGN KEY ("generation_run_id") REFERENCES "public"."generation_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "base" ADD CONSTRAINT "base_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client" ADD CONSTRAINT "client_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_run" ADD CONSTRAINT "generation_run_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_run" ADD CONSTRAINT "generation_run_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_run" ADD CONSTRAINT "generation_run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_variation" ADD CONSTRAINT "script_variation_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_variation" ADD CONSTRAINT "script_variation_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_variation" ADD CONSTRAINT "script_variation_winning_script_id_winning_script_id_fk" FOREIGN KEY ("winning_script_id") REFERENCES "public"."winning_script"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_variation" ADD CONSTRAINT "script_variation_generation_run_id_generation_run_id_fk" FOREIGN KEY ("generation_run_id") REFERENCES "public"."generation_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_variation" ADD CONSTRAINT "script_variation_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_test" ADD CONSTRAINT "video_test_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_test" ADD CONSTRAINT "video_test_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_test" ADD CONSTRAINT "video_test_base_id_base_id_fk" FOREIGN KEY ("base_id") REFERENCES "public"."base"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_test" ADD CONSTRAINT "video_test_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_test_item" ADD CONSTRAINT "video_test_item_video_test_id_video_test_id_fk" FOREIGN KEY ("video_test_id") REFERENCES "public"."video_test"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_test_item" ADD CONSTRAINT "video_test_item_angle_id_angle_id_fk" FOREIGN KEY ("angle_id") REFERENCES "public"."angle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "winning_script" ADD CONSTRAINT "winning_script_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "winning_script" ADD CONSTRAINT "winning_script_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "winning_script" ADD CONSTRAINT "winning_script_video_test_item_id_video_test_item_id_fk" FOREIGN KEY ("video_test_item_id") REFERENCES "public"."video_test_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "angle_ws_idx" ON "angle" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "angle_product_status_idx" ON "angle" USING btree ("product_id","status");--> statement-breakpoint
CREATE INDEX "angle_product_created_idx" ON "angle" USING btree ("product_id","created_at");--> statement-breakpoint
CREATE INDEX "base_ws_idx" ON "base" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "base_product_version_uq" ON "base" USING btree ("product_id","version");--> statement-breakpoint
CREATE INDEX "client_ws_idx" ON "client" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "run_ws_idx" ON "generation_run" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "run_user_created_idx" ON "generation_run" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "invite_ws_idx" ON "invite" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "membership_ws_user_uq" ON "membership" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "membership_user_idx" ON "membership" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "product_ws_idx" ON "product" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "product_client_idx" ON "product" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "variation_ws_idx" ON "script_variation" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "variation_script_idx" ON "script_variation" USING btree ("winning_script_id","format_id");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "video_test_ws_idx" ON "video_test" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "video_test_product_idx" ON "video_test" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "video_test_item_test_idx" ON "video_test_item" USING btree ("video_test_id");--> statement-breakpoint
CREATE INDEX "winning_script_ws_idx" ON "winning_script" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "winning_script_product_idx" ON "winning_script" USING btree ("product_id");