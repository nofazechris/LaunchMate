CREATE TABLE "order_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"amount_units" text NOT NULL,
	"payout_addresses" jsonb NOT NULL,
	"status" text DEFAULT 'awaiting' NOT NULL,
	"tx_hash" text,
	"payer_address" text,
	"paid_at" timestamp with time zone,
	"tagged" boolean DEFAULT false NOT NULL,
	"scanned_block" bigint NOT NULL,
	"checked_at" timestamp with time zone,
	"quote_rfq_id" text,
	"quote_taker" text,
	"conversion_tx_hash" text,
	"conversion_tagged" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "payout_address" text;--> statement-breakpoint
ALTER TABLE "order_payments" ADD CONSTRAINT "order_payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_payments" ADD CONSTRAINT "order_payments_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "order_payments_order_uq" ON "order_payments" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_payments_tx_uq" ON "order_payments" USING btree ("tx_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "order_payments_conversion_uq" ON "order_payments" USING btree ("conversion_tx_hash");--> statement-breakpoint
CREATE INDEX "order_payments_biz_idx" ON "order_payments" USING btree ("business_id","status");