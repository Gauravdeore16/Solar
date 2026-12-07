# SunGET Solar — Solar Products & Online Ordering Platform

Full-stack solar equipment e-commerce platform built with **HTML5, CSS3, Vanilla ES6 JavaScript, Supabase (Auth, PostgreSQL, RLS, Storage, Edge Functions), and Razorpay**.

## Project Structure

- **Public Storefront**: `index.html`, `products.html`, `product-details.html`, `about.html`, `contact.html`
- **Authentication**: `auth/login.html`, `auth/register.html`, `auth/forgot-password.html`
- **Customer Portal**: `customer/account.html`, `customer/profile.html`, `customer/addresses.html`, `customer/cart.html`, `customer/checkout.html`, `customer/orders.html`, `customer/order-details.html`
- **Admin / Staff Portal**: `admin/index.html`, `admin/products.html`, `admin/orders.html`, `admin/customers.html`, `admin/enquiries.html`
- **Backend**: `supabase/migrations/schema.sql`, `supabase/functions/` (`place-order`, `create-payment`, `verify-payment`, `payment-webhook`, `cancel-order`)

## Quick Setup Guide

### 1. Supabase Database & Storage Setup
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase Dashboard and execute the full contents of [`supabase/migrations/schema.sql`](supabase/migrations/schema.sql).
   - This creates all 12 tables (`profiles`, `user_roles`, `categories`, `products`, `addresses`, `cart_items`, `wishlists`, `orders`, `order_items`, `payments`, `order_status_history`, `enquiries`), triggers, atomic RPCs, Row Level Security (RLS) policies, the `product-images` storage bucket, and 12 seeded solar products across 6 categories.

### 2. Connect Frontend Config
Update [`js/config.js`](js/config.js) with your project keys:
- `SUPABASE_URL`: From Supabase **Project Settings -> API**
- `SUPABASE_ANON_KEY`: Public `anon` key from **Project Settings -> API**
- `RAZORPAY_KEY_ID`: Your Razorpay Test/Live Key ID (e.g. `rzp_test_...`)

### 3. Deploy Edge Functions & Payment Secrets
Install the [Supabase CLI](https://supabase.com/docs/guides/cli), link your project, set secrets, and deploy:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_ID

supabase secrets set \
  RAZORPAY_KEY_ID=rzp_test_xxx \
  RAZORPAY_KEY_SECRET=your_razorpay_secret \
  RAZORPAY_WEBHOOK_SECRET=your_webhook_secret

supabase functions deploy place-order
supabase functions deploy create-payment
supabase functions deploy verify-payment
supabase functions deploy cancel-order
supabase functions deploy payment-webhook --no-verify-jwt
```

In your Razorpay Dashboard (**Webhooks**), point the webhook URL to:
`https://YOUR_PROJECT_ID.supabase.co/functions/v1/payment-webhook`
and subscribe to `payment.captured` and `payment.failed`.

### 4. Create Your First Admin Account
1. Register a normal account through `auth/register.html`.
2. In Supabase **SQL Editor**, promote that user to `admin`:

```sql
update public.user_roles
set role = 'admin'
where user_id = (
  select id from auth.users where email = 'your-admin@example.com'
);
```

3. Log out and log back in — the **Admin** button will appear in the header.

### 5. Local Preview & GitHub Pages Deployment
Serve locally with any static HTTP server (required for ES modules):

```bash
npx serve .
# or: python -m http.server 8080
```

To deploy to **GitHub Pages**:
1. Push this repository to GitHub.
2. Go to **Settings -> Pages -> Deploy from a branch** (`main` / root `/`).
3. Optional custom domain: add your domain in **Pages -> Custom domain**, create `A`/`CNAME` DNS records at your registrar, and enable **Enforce HTTPS**.
