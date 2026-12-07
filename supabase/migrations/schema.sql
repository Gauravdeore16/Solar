-- ============================================================================
-- SunGET Solar – Complete Supabase PostgreSQL Schema, RLS, Functions & Seed
-- ============================================================================

-- Extensions
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. UTILITY FUNCTIONS & TRIGGERS
-- ============================================================================

create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- Profiles (linked 1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- User Roles (trusted server-controlled authorization table)
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null default 'customer' check (role in ('customer', 'staff', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text not null default '',
  icon text not null default 'sun',
  image_url text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null,
  slug text not null unique,
  sku text not null unique,
  description text not null default '',
  specifications jsonb not null default '{}'::jsonb,
  price numeric(10, 2) not null check (price >= 0),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent >= 0 and discount_percent <= 95),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  image_url text,
  gallery_urls jsonb not null default '[]'::jsonb,
  is_featured boolean not null default false,
  is_bestseller boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Addresses
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text not null,
  phone text not null,
  address_line1 text not null,
  address_line2 text default '',
  city text not null,
  state text not null,
  postal_code text not null,
  country text not null default 'India',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Cart Items (persistent per user)
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null default 1 check (quantity > 0 and quantity <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, product_id)
);

-- Wishlists
create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

-- Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  address_id uuid references public.addresses(id) on delete set null,
  shipping_address jsonb not null,
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  delivery_charge numeric(10, 2) not null default 0 check (delivery_charge >= 0),
  discount_total numeric(10, 2) not null default 0 check (discount_total >= 0),
  total_amount numeric(10, 2) not null check (total_amount >= 0),
  payment_method text not null check (payment_method in ('COD', 'UPI', 'CARD', 'NETBANKING', 'RAZORPAY')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'failed', 'refund_pending', 'refunded')),
  order_status text not null default 'pending' check (order_status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  notes text default '',
  cancellation_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Order Items
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  product_sku text not null,
  product_image text,
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  discount_percent numeric(5, 2) not null default 0,
  final_unit_price numeric(10, 2) not null check (final_unit_price >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(10, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

-- Payments
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  payment_method text not null,
  gateway text not null default 'cod' check (gateway in ('cod', 'razorpay')),
  gateway_order_id text,
  gateway_payment_id text,
  gateway_signature text,
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null default 'INR',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refund_pending', 'refunded')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Order Status History (for tracking timeline)
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  note text default '',
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Customer Enquiries
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  email text not null,
  phone text not null default '',
  enquiry_type text not null default 'General',
  subject text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'in_progress', 'resolved')),
  staff_notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Wait: fix duplicate boolean keyword on products.is_bestseller if any — let's inspect!
-- Oops, let's check line 61 above: we wrote `is_bestseller boolean boolean not null default false`. Let's make sure to fix that!

-- ============================================================================
-- 3. INDEXES
-- ============================================================================

create index if not exists idx_products_category on public.products(category_id);
create index if not exists idx_products_active on public.products(is_active);
create index if not exists idx_addresses_user on public.addresses(user_id);
create index if not exists idx_cart_items_user on public.cart_items(user_id);
create index if not exists idx_wishlists_user on public.wishlists(user_id);
create index if not exists idx_orders_user on public.orders(user_id);
create index if not exists idx_orders_status on public.orders(order_status);
create index if not exists idx_order_items_order on public.order_items(order_id);
create index if not exists idx_payments_order on public.payments(order_id);
create index if not exists idx_payments_gateway_order on public.payments(gateway_order_id);
create index if not exists idx_order_history_order on public.order_status_history(order_id);
create index if not exists idx_enquiries_status on public.enquiries(status);

-- ============================================================================
-- 4. UPDATED_AT TRIGGERS & AUTH SIGNUP TRIGGER
-- ============================================================================

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_user_roles_updated_at on public.user_roles;
create trigger trg_user_roles_updated_at before update on public.user_roles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at before update on public.products
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_addresses_updated_at on public.addresses;
create trigger trg_addresses_updated_at before update on public.addresses
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_cart_items_updated_at on public.cart_items;
create trigger trg_cart_items_updated_at before update on public.cart_items
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at before update on public.orders
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before update on public.payments
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_enquiries_updated_at on public.enquiries;
create trigger trg_enquiries_updated_at before update on public.enquiries
  for each row execute function public.handle_updated_at();

-- Auto-create profile & default customer role when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do update
    set email = excluded.email;

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ensure only one default address per user
create or replace function public.ensure_single_default_address()
returns trigger
language plpgsql
as $$
begin
  if new.is_default = true then
    update public.addresses
    set is_default = false
    where user_id = new.user_id and id <> new.id and is_default = true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_single_default_address on public.addresses;
create trigger trg_single_default_address
  before insert or update on public.addresses
  for each row execute function public.ensure_single_default_address();

-- ============================================================================
-- 5. SECURITY HELPERS (Trusted Role Verification)
-- ============================================================================

create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from public.user_roles where user_id = auth.uid()),
    'customer'
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role in ('staff', 'admin')
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = 'admin'
  );
$$;

-- ============================================================================
-- 6. ATOMIC ORDER & CANCELLATION BUSINESS LOGIC FUNCTIONS
-- ============================================================================

create sequence if not exists public.order_number_seq start 1001;

create or replace function public.generate_order_number()
returns text
language plpgsql
as $$
declare
  seq_val bigint;
begin
  seq_val := nextval('public.order_number_seq');
  return 'SGT-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(seq_val::text, 4, '0');
end;
$$;

-- Server-side delivery fee rule: free shipping >= Rs 15,000, else Rs 499
create or replace function public.calculate_delivery_charge(p_subtotal numeric)
returns numeric
language sql
immutable
as $$
  select case
    when p_subtotal <= 0 then 0::numeric(10,2)
    when p_subtotal >= 15000 then 0::numeric(10,2)
    else 499::numeric(10,2)
  end;
$$;

-- Place a Cash on Delivery (COD) order atomically from the authenticated user's cart
create or replace function public.place_cod_order(
  p_address_id uuid,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_addr public.addresses%rowtype;
  v_cart_count integer;
  v_subtotal numeric(10,2) := 0;
  v_discount_total numeric(10,2) := 0;
  v_delivery numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_order_id uuid;
  v_order_number text;
  v_item record;
  v_unit_final numeric(10,2);
  v_line_total numeric(10,2);
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  -- Validate address ownership
  select * into v_addr
  from public.addresses
  where id = p_address_id and user_id = v_user_id;

  if not found then
    raise exception 'Invalid delivery address';
  end if;

  -- Check cart is non-empty
  select count(*) into v_cart_count
  from public.cart_items
  where user_id = v_user_id;

  if v_cart_count = 0 then
    raise exception 'Your shopping cart is empty';
  end if;

  -- Lock products in cart order to prevent race conditions and verify stock
  for v_item in
    select
      ci.id as cart_item_id,
      ci.quantity,
      p.id as product_id,
      p.name,
      p.sku,
      p.image_url,
      p.price,
      p.discount_percent,
      p.stock_quantity,
      p.is_active
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.user_id = v_user_id
    order by ci.created_at
    for update of p
  loop
    if not v_item.is_active then
      raise exception 'Product "%" is no longer available', v_item.name;
    end if;

    if v_item.stock_quantity < v_item.quantity then
      raise exception 'Insufficient stock for "%". Available: %', v_item.name, v_item.stock_quantity;
    end if;

    v_unit_final := round(v_item.price * (1 - coalesce(v_item.discount_percent, 0) / 100.0), 2);
    v_line_total := round(v_unit_final * v_item.quantity, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_discount_total := v_discount_total + round((v_item.price - v_unit_final) * v_item.quantity, 2);
  end loop;

  v_delivery := public.calculate_delivery_charge(v_subtotal);
  v_total := round(v_subtotal + v_delivery, 2);
  v_order_number := public.generate_order_number();

  insert into public.orders (
    order_number,
    user_id,
    address_id,
    shipping_address,
    subtotal,
    delivery_charge,
    discount_total,
    total_amount,
    payment_method,
    payment_status,
    order_status,
    notes
  ) values (
    v_order_number,
    v_user_id,
    v_addr.id,
    jsonb_build_object(
      'label', v_addr.label,
      'recipient_name', v_addr.recipient_name,
      'phone', v_addr.phone,
      'address_line1', v_addr.address_line1,
      'address_line2', v_addr.address_line2,
      'city', v_addr.city,
      'state', v_addr.state,
      'postal_code', v_addr.postal_code,
      'country', v_addr.country
    ),
    v_subtotal,
    v_delivery,
    v_discount_total,
    v_total,
    'COD',
    'pending',
    'confirmed',
    coalesce(p_notes, '')
  )
  returning id into v_order_id;

  -- Insert order items and decrement stock
  for v_item in
    select
      ci.quantity,
      p.id as product_id,
      p.name,
      p.sku,
      p.image_url,
      p.price,
      p.discount_percent
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.user_id = v_user_id
  loop
    v_unit_final := round(v_item.price * (1 - coalesce(v_item.discount_percent, 0) / 100.0), 2);
    v_line_total := round(v_unit_final * v_item.quantity, 2);

    insert into public.order_items (
      order_id, product_id, product_name, product_sku, product_image,
      unit_price, discount_percent, final_unit_price, quantity, line_total
    ) values (
      v_order_id, v_item.product_id, v_item.name, v_item.sku, v_item.image_url,
      v_item.price, v_item.discount_percent, v_unit_final, v_item.quantity, v_line_total
    );

    update public.products
    set stock_quantity = stock_quantity - v_item.quantity
    where id = v_item.product_id;
  end loop;

  -- Create payment record
  insert into public.payments (
    order_id, user_id, payment_method, gateway, amount, currency, status
  ) values (
    v_order_id, v_user_id, 'COD', 'cod', v_total, 'INR', 'pending'
  );

  -- Record initial tracking history
  insert into public.order_status_history (order_id, status, note, changed_by)
  values (v_order_id, 'confirmed', 'COD order placed and confirmed', v_user_id);

  -- Clear user's persistent cart
  delete from public.cart_items where user_id = v_user_id;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_amount', v_total,
    'payment_method', 'COD',
    'payment_status', 'pending',
    'order_status', 'confirmed'
  );
end;
$$;

-- Cancel an order according to cancellation rules (allowed before shipped)
create or replace function public.cancel_my_order(
  p_order_id uuid,
  p_reason text default 'Cancelled by customer'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_oi record;
  v_new_payment_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.user_id <> v_user_id and not public.is_staff() then
    raise exception 'Not authorized to cancel this order';
  end if;

  if v_order.order_status in ('shipped', 'delivered', 'cancelled') then
    raise exception 'Orders in "%" status cannot be cancelled', v_order.order_status;
  end if;

  -- Restore stock if order had already deducted stock (COD or paid online)
  if v_order.payment_method = 'COD' or v_order.payment_status = 'paid' then
    for v_oi in
      select product_id, quantity
      from public.order_items
      where order_id = v_order.id and product_id is not null
    loop
      update public.products
      set stock_quantity = stock_quantity + v_oi.quantity
      where id = v_oi.product_id;
    end loop;
  end if;

  v_new_payment_status := case
    when v_order.payment_status = 'paid' then 'refund_pending'
    else v_order.payment_status
  end;

  update public.orders
  set
    order_status = 'cancelled',
    payment_status = v_new_payment_status,
    cancellation_reason = coalesce(nullif(trim(p_reason), ''), 'Cancelled by user')
  where id = v_order.id;

  update public.payments
  set status = v_new_payment_status
  where order_id = v_order.id;

  insert into public.order_status_history (order_id, status, note, changed_by)
  values (v_order.id, 'cancelled', coalesce(nullif(trim(p_reason), ''), 'Cancelled'), v_user_id);

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_status', 'cancelled',
    'payment_status', v_new_payment_status
  );
end;
$$;

-- ============================================================================
-- 7. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.addresses enable row level security;
alter table public.cart_items enable row level security;
alter table public.wishlists enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.order_status_history enable row level security;
alter table public.enquiries enable row level security;

-- PROFILES
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_staff());

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- USER_ROLES (never editable by regular customers!)
create policy "Users can view own role"
  on public.user_roles for select
  using (auth.uid() = user_id or public.is_staff());

create policy "Admins can manage roles"
  on public.user_roles for all
  using (public.is_admin())
  with check (public.is_admin());

-- CATEGORIES (public read active, admin write)
create policy "Anyone can view active categories"
  on public.categories for select
  using (is_active = true or public.is_staff());

create policy "Staff can manage categories"
  on public.categories for all
  using (public.is_staff())
  with check (public.is_staff());

-- PRODUCTS (public read active, admin/staff write)
create policy "Anyone can view active products"
  on public.products for select
  using (is_active = true or public.is_staff());

create policy "Staff can insert products"
  on public.products for insert
  with check (public.is_staff());

create policy "Staff can update products"
  on public.products for update
  using (public.is_staff())
  with check (public.is_staff());

create policy "Admin can delete products"
  on public.products for delete
  using (public.is_admin() or public.is_staff());

-- ADDRESSES (strictly own user)
create policy "Users can manage own addresses"
  on public.addresses for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- CART_ITEMS (strictly own user)
create policy "Users can manage own cart"
  on public.cart_items for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- WISHLISTS (strictly own user)
create policy "Users can manage own wishlist"
  on public.wishlists for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ORDERS (customers read own only; staff read & update status; creation via Edge Function / RPC)
create policy "Users can view own orders and staff can view all"
  on public.orders for select
  using (auth.uid() = user_id or public.is_staff());

create policy "Staff can update orders"
  on public.orders for update
  using (public.is_staff())
  with check (public.is_staff());

-- ORDER_ITEMS
create policy "Users can view own order items and staff can view all"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = auth.uid() or public.is_staff())
    )
  );

-- PAYMENTS
create policy "Users can view own payments and staff can view all"
  on public.payments for select
  using (auth.uid() = user_id or public.is_staff());

create policy "Staff can update payments"
  on public.payments for update
  using (public.is_staff())
  with check (public.is_staff());

-- ORDER_STATUS_HISTORY
create policy "Users can view own order history and staff can view all"
  on public.order_status_history for select
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = auth.uid() or public.is_staff())
    )
  );

create policy "Staff can insert order status history"
  on public.order_status_history for insert
  with check (public.is_staff());

-- ENQUIRIES (guests & users can submit; customers see own; staff see/manage all)
create policy "Anyone can submit enquiries"
  on public.enquiries for insert
  with check (user_id is null or auth.uid() = user_id);

create policy "Users can view own enquiries and staff can view all"
  on public.enquiries for select
  using (auth.uid() = user_id or public.is_staff());

create policy "Staff can update enquiries"
  on public.enquiries for update
  using (public.is_staff())
  with check (public.is_staff());

-- ============================================================================
-- 8. STORAGE BUCKET FOR PRODUCT IMAGES
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy "Public read access for product images"
  on storage.objects for select
  using (bucket_id = 'product-images');

create policy "Staff can upload product images"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_staff());

create policy "Staff can update product images"
  on storage.objects for update
  using (bucket_id = 'product-images' and public.is_staff());

create policy "Staff can delete product images"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_staff());

-- ============================================================================
-- 9. SEED DATA (6 Categories & 12 Initial Solar Products)
-- ============================================================================

insert into public.categories (name, slug, description, icon, display_order) values
  ('Solar Panels', 'solar-panels', 'High-efficiency Mono PERC & Bifacial photovoltaic modules for residential and commercial rooftops.', 'panel', 1),
  ('Solar Inverters', 'solar-inverters', 'Smart hybrid, on-grid, and off-grid MPPT solar inverters with mobile app monitoring.', 'inverter', 2),
  ('Solar Batteries', 'solar-batteries', 'Deep-cycle LiFePO4 lithium and tubular solar batteries for reliable backup power.', 'battery', 3),
  ('Solar Water Heaters', 'solar-water-heaters', 'Evacuated tube (ETC) and flat-plate pressurized solar water heating systems.', 'heater', 4),
  ('Solar Street Lights', 'solar-street-lights', 'All-in-one dusk-to-dawn LED solar street and garden lights with motion sensors.', 'light', 5),
  ('Solar Accessories', 'solar-accessories', 'MPPT charge controllers, DC cables, MC4 connectors, ACDB/DCDB protection boxes, and mounting kits.', 'accessory', 6)
on conflict (slug) do nothing;

insert into public.products (
  category_id, name, slug, sku, description, specifications,
  price, discount_percent, stock_quantity, image_url, is_featured, is_bestseller
)
select
  c.id, p.name, p.slug, p.sku, p.description, p.specifications::jsonb,
  p.price, p.discount_percent, p.stock_quantity, p.image_url, p.is_featured, p.is_bestseller
from (
  values
  (
    'solar-panels',
    'SunGET 550W Mono PERC Half-Cut Solar Panel',
    'sunget-550w-mono-perc-panel',
    'SGT-PNL-550M',
    'Tier-1 144-cell Mono PERC Half-Cut solar module engineered for maximum energy yield even in low-light and high-temperature Indian climates. Includes 25-year linear performance warranty.',
    '{"Power Output":"550 Wp","Cell Type":"Mono PERC Half-Cut (144 Cells)","Module Efficiency":"21.3%","Open Circuit Voltage (Voc)":"49.8 V","Short Circuit Current (Isc)":"13.98 A","Dimensions":"2278 x 1134 x 35 mm","Warranty":"12 Yrs Product / 25 Yrs Performance"}',
    16500.00, 10, 48, 'assets/images/products/panel-mono-550.svg', true, true
  ),
  (
    'solar-panels',
    'SunGET 440W Bifacial Glass-to-Glass Panel',
    'sunget-440w-bifacial-panel',
    'SGT-PNL-440B',
    'Dual-glass N-Type TOPCon bifacial solar panel capable of harvesting up to 25% additional rear-side albedo sunlight on white roofs and elevated pergolas.',
    '{"Power Output":"440 Wp (+25% Bifacial Gain)","Cell Type":"N-Type TOPCon Bifacial","Module Efficiency":"22.1%","Frame":"Anodized Aluminum Alloy","Protection":"IP68 Junction Box","Dimensions":"1762 x 1134 x 30 mm","Warranty":"15 Yrs Product / 30 Yrs Performance"}',
    14800.00, 8, 32, 'assets/images/products/panel-bifacial-440.svg', true, false
  ),
  (
    'solar-inverters',
    'SunGET Pro 5kW Hybrid MPPT Solar Inverter',
    'sunget-pro-5kw-hybrid-inverter',
    'SGT-INV-5000H',
    'Pure sine wave 5kW hybrid inverter with dual MPPT trackers, seamless <10ms UPS switchover, Wi-Fi monitoring app, and compatibility with both grid export and lithium batteries.',
    '{"Rated Power":"5000 VA / 5000 W","System Voltage":"48 V DC","MPPT Range":"120V - 450V DC (Dual MPPT)","Max PV Input":"6500 W","Efficiency":"97.6%","Connectivity":"Built-in Wi-Fi + RS485 BMS","Warranty":"5 Years Onsite"}',
    54999.00, 12, 18, 'assets/images/products/inverter-hybrid-5kw.svg', true, true
  ),
  (
    'solar-inverters',
    'SunGET GridTie 3kW Single-Phase On-Grid Inverter',
    'sunget-gridtie-3kw-inverter',
    'SGT-INV-3000G',
    'Compact IP65 weatherproof string inverter built for residential net-metering rooftops with ultra-low startup voltage and smart surge protection.',
    '{"Rated Power":"3000 W","Phase":"Single Phase (230V AC)","Max Efficiency":"98.1%","Ingress Protection":"IP65 Outdoor Rated","MPPT Trackers":"1 MPPT","Display":"OLED + Mobile App","Warranty":"7 Years Standard"}',
    31500.00, 5, 25, 'assets/images/products/inverter-ongrid-3kw.svg', false, true
  ),
  (
    'solar-batteries',
    'SunGET Vault 5.12kWh LiFePO4 Lithium Solar Battery',
    'sunget-vault-5kwh-lifepo4-battery',
    'SGT-BAT-5120L',
    'Wall-mountable 48V 100Ah Lithium Iron Phosphate (LiFePO4) smart storage unit with 6000+ cycle life, integrated smart BMS, and parallel expansion up to 15 units.',
    '{"Nominal Energy":"5.12 kWh (51.2V 100Ah)","Chemistry":"LiFePO4 (Grade-A Cells)","Cycle Life":"6000+ Cycles @ 80% DoD","Max Charge/Discharge":"100 A Continuous","Communication":"CAN / RS485 / Bluetooth","Dimensions":"480 x 580 x 165 mm","Warranty":"10 Years"}',
    89500.00, 10, 14, 'assets/images/products/battery-lifepo4-5kwh.svg', true, true
  ),
  (
    'solar-batteries',
    'SunGET PowerMax 150Ah C10 Tubular Solar Battery',
    'sunget-powermax-150ah-tubular-battery',
    'SGT-BAT-150T',
    'Heavy-duty 12V 150Ah C10-rated tall tubular lead-acid solar battery built for frequent power cuts and off-grid home backup systems.',
    '{"Capacity":"150 Ah @ C10","Nominal Voltage":"12 V DC","Plate Type":"High-Pressure Die-Cast Tubular","Electrolyte Indicator":"6 Float Indicators","Water Topping":"Ultra-low maintenance","Warranty":"60 Months (36F + 24P)"}',
    16200.00, 6, 40, 'assets/images/products/battery-tubular-150ah.svg', false, false
  ),
  (
    'solar-water-heaters',
    'SunGET ThermoFlow 200 LPD ETC Solar Water Heater',
    'sunget-thermoflow-200-lpd-water-heater',
    'SGT-WTR-200ETC',
    '200 Litres Per Day evacuated glass tube solar water heater with 304-grade stainless steel inner tank, 50mm PUF insulation, and optional electric backup port for cloudy days.',
    '{"Tank Capacity":"200 LPD (4-6 Persons)","Collector Type":"20 Borosilicate 3-Layer ETC Tubes","Inner Tank":"SS 304 Food-Grade Steel","Insulation":"50 mm High-Density PUF","Max Temperature":"Up to 80 C","Warranty":"5 Years Tank Warranty"}',
    24500.00, 8, 16, 'assets/images/products/water-heater-200lpd.svg', true, false
  ),
  (
    'solar-water-heaters',
    'SunGET Pressurized 300 LPD Copper-Coil Solar Heater',
    'sunget-pressurized-300-lpd-heater',
    'SGT-WTR-300PRS',
    'High-pressure 300 LPD solar water heating system designed for multi-story homes with pressure booster pumps and rain-shower bathrooms.',
    '{"Tank Capacity":"300 LPD (6-8 Persons)","Working Pressure":"Up to 4 Bar","Heat Exchanger":"Pure Copper Coil","Stand":"Powder-Coated Galvanized Steel","Warranty":"7 Years"}',
    42000.00, 10, 9, 'assets/images/products/water-heater-300lpd.svg', false, false
  ),
  (
    'solar-street-lights',
    'SunGET LumiPro 60W All-in-One Solar Street Light',
    'sunget-lumipro-60w-street-light',
    'SGT-LGT-60W',
    'Integrated 60W high-lumen Bridgelux LED street light with built-in monocrystalline solar panel, LiFePO4 battery, PIR motion dimming, and IP66 die-cast aluminum body.',
    '{"LED Output":"60 W (7800 Lumens)","Battery":"12.8V 30Ah LiFePO4 Built-in","Backup":"2-3 Rainy Days","Sensor":"Radar PIR Motion + Dusk-to-Dawn","Protection":"IP66 Waterproof","Pole Height":"5 - 7 Meters Recommended"}',
    6800.00, 15, 65, 'assets/images/products/street-light-60w.svg', true, true
  ),
  (
    'solar-street-lights',
    'SunGET GardenGlow 24W Solar Bollard & Pathway Light',
    'sunget-gardenglow-24w-pathway-light',
    'SGT-LGT-24W',
    'Architectural warm-white solar pathway and perimeter floodlight for driveways, villas, farmhouses, and commercial campuses.',
    '{"LED Output":"24 W (3000K / 6000K Switchable)","Battery":"LiFePO4 12Ah","Charging Time":"5-6 Hours Full Sun","Protection":"IP65 Weatherproof","Mounting":"Wall / Pole / Ground Stake"}',
    3200.00, 10, 80, 'assets/images/products/street-light-24w.svg', false, false
  ),
  (
    'solar-accessories',
    'SunGET SmartMPPT 60A 12V/24V/48V Charge Controller',
    'sunget-smartmppt-60a-charge-controller',
    'SGT-ACC-MPPT60',
    'High-tracking-efficiency (99.5%) 60A MPPT solar charge controller supporting lithium, AGM, gel, and tubular batteries with backlit LCD and temperature compensation.',
    '{"Max Charge Current":"60 A","Auto System Voltage":"12V / 24V / 36V / 48V","Max PV Open Voltage":"150 V DC","Tracking Efficiency":"99.5%","Cooling":"Dual Smart Fan","Warranty":"2 Years"}',
    8900.00, 12, 42, 'assets/images/products/accessory-mppt-60a.svg', true, true
  ),
  (
    'solar-accessories',
    'SunGET Complete DC Protection Kit (4mm Cable + MC4 + DCDB)',
    'sunget-dc-protection-kit',
    'SGT-ACC-DCKIT',
    'Pre-wired 1-in 1-out 1000V DC Distribution Box with Type-2 SPD surge arrestor, 16A DC MCB, 20m TUV-certified 4 sq.mm solar DC cable pair, and 4 pairs of IP68 MC4 connectors.',
    '{"Max DC Voltage":"1000 V DC","SPD Rating":"Type 2 1000V Surge Protector","Cable Length":"10m Red + 10m Black (4 sq.mm TUV)","Connectors":"4 Pairs Original MC4 IP68","Enclosure":"IP65 Polycarbonate Box"}',
    4450.00, 5, 55, 'assets/images/products/accessory-dc-kit.svg', false, false
  )
) as p(
  cat_slug, name, slug, sku, description, specifications,
  price, discount_percent, stock_quantity, image_url, is_featured, is_bestseller
)
join public.categories c on c.slug = p.cat_slug
on conflict (sku) do nothing;
