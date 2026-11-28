CREATE TABLE products (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE settings (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE orders (
  id TEXT PRIMARY KEY NOT NULL,
  visitor TEXT NOT NULL,
  data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'encaminhado',
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX orders_created ON orders (created_at DESC);
