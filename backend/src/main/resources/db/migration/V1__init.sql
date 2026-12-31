-- OrderFlow schema. Hibernate never changes this; Flyway owns it.

create table users (
  id            bigserial primary key,
  email         varchar(255) not null unique,
  password_hash varchar(100) not null,
  full_name     varchar(120) not null,
  role          varchar(20)  not null check (role in ('CUSTOMER', 'ADMIN')),
  created_at    timestamptz  not null default now()
);

create table products (
  id          bigserial primary key,
  sku         varchar(40)   not null unique,
  name        varchar(150)  not null,
  description text,
  category    varchar(60)   not null,
  price       numeric(12,2) not null check (price >= 0),
  active      boolean       not null default true,
  version     bigint        not null default 0,   -- optimistic locking for concurrent admin edits
  created_at  timestamptz   not null default now(),
  updated_at  timestamptz   not null default now()
);
create index ix_products_category on products (category);

-- One row per product. available = on_hand - reserved.
-- The CHECK constraints are the last line of defence: even a buggy query cannot oversell.
create table inventory (
  product_id bigint  primary key references products (id) on delete cascade,
  on_hand    integer not null check (on_hand >= 0),
  reserved   integer not null default 0 check (reserved >= 0),
  constraint ck_inventory_reserved_le_on_hand check (reserved <= on_hand)
);

-- Append-only audit trail of every stock change.
create table inventory_movements (
  id            bigserial primary key,
  product_id    bigint       not null references products (id),
  type          varchar(20)  not null check (type in ('ADJUSTMENT', 'RESERVED', 'RELEASED', 'CONSUMED', 'RESTOCKED')),
  quantity      integer      not null,
  reason        varchar(255),
  order_id      bigint,
  actor_user_id bigint,
  created_at    timestamptz  not null default now()
);
create index ix_movements_product on inventory_movements (product_id, id desc);

-- Server-side cart: one row per (user, product).
create table cart_items (
  id         bigserial primary key,
  user_id    bigint      not null references users (id) on delete cascade,
  product_id bigint      not null references products (id),
  quantity   integer     not null check (quantity between 1 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_cart_user_product unique (user_id, product_id)
);

create table orders (
  id                     bigserial primary key,
  reference              varchar(30)   not null unique,
  user_id                bigint        not null references users (id),
  customer_email         varchar(255)  not null,
  customer_name          varchar(120)  not null,
  shipping_name          varchar(120)  not null,
  shipping_address       varchar(500)  not null,
  status                 varchar(20)   not null
    check (status in ('PENDING_PAYMENT', 'PAYMENT_FAILED', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
  total_amount           numeric(12,2) not null check (total_amount >= 0),
  reservation_expires_at timestamptz,
  version                bigint        not null default 0,
  created_at             timestamptz   not null default now(),
  updated_at             timestamptz   not null default now()
);
create index ix_orders_user on orders (user_id, id desc);
create index ix_orders_status on orders (status);
create index ix_orders_reservation on orders (reservation_expires_at)
  where status in ('PENDING_PAYMENT', 'PAYMENT_FAILED');

-- Item snapshots: later price/name changes must never rewrite history.
create table order_items (
  id           bigserial primary key,
  order_id     bigint        not null references orders (id) on delete cascade,
  product_id   bigint        not null references products (id),
  sku          varchar(40)   not null,
  product_name varchar(150)  not null,
  unit_price   numeric(12,2) not null,
  quantity     integer       not null check (quantity > 0),
  line_total   numeric(12,2) not null
);
create index ix_order_items_order on order_items (order_id);

create table order_status_history (
  id            bigserial primary key,
  order_id      bigint      not null references orders (id) on delete cascade,
  from_status   varchar(20),
  to_status     varchar(20) not null,
  actor         varchar(20) not null,
  actor_user_id bigint,
  note          varchar(255),
  changed_at    timestamptz not null default now()
);
create index ix_history_order on order_status_history (order_id, id);

-- One row per simulated payment attempt.
create table payments (
  id                 bigserial primary key,
  order_id           bigint        not null references orders (id),
  attempt_no         integer       not null,
  status             varchar(20)   not null check (status in ('SUCCEEDED', 'FAILED', 'REFUNDED')),
  amount             numeric(12,2) not null,
  failure_reason     varchar(255),
  provider_reference varchar(60),
  created_at         timestamptz   not null default now(),
  updated_at         timestamptz   not null default now(),
  constraint uq_payment_attempt unique (order_id, attempt_no)
);

-- Idempotency ledger for checkout. The unique constraint is what makes duplicates impossible.
create table idempotency_keys (
  id           bigserial primary key,
  user_id      bigint      not null references users (id),
  idem_key     varchar(100) not null,
  request_hash varchar(64)  not null,
  order_id     bigint references orders (id),
  created_at   timestamptz  not null default now(),
  constraint uq_idempotency_user_key unique (user_id, idem_key)
);
