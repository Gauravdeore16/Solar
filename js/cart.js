// ============================================================================
// SunGET Solar — Persistent Shopping Cart (Supabase + Guest Sync)
// ============================================================================

import { getCurrentUser } from './auth.js';
import {
  calculateDelivery,
  discountedPrice,
  escapeHtml,
  FALLBACK_PRODUCTS,
  formatINR,
  getBasePath,
  getSupabase,
  resolveAssetUrl,
  showToast,
} from './supabase.js';

const GUEST_CART_KEY = 'sunget_guest_cart';

function getGuestCart() {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setGuestCart(items) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
}

export async function getCartItems() {
  const supabase = getSupabase();
  const user = await getCurrentUser();

  if (supabase && user) {
    const { data, error } = await supabase
      .from('cart_items')
      .select('id, quantity, product:products(*, category:categories(name, slug))')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Failed to fetch cart:', error);
      return [];
    }
    return (data || [])
      .map((row) => ({
        id: row.id,
        quantity: row.quantity,
        product: Array.isArray(row.product) ? row.product[0] : row.product,
      }))
      .filter((row) => row.product && row.product.is_active);
  }

  // Guest mode (local preview before login)
  const guest = getGuestCart();
  if (!guest.length) return [];

  if (supabase) {
    const ids = guest.map((g) => g.product_id);
    const { data: products } = await supabase
      .from('products')
      .select('*, category:categories(name, slug)')
      .in('id', ids)
      .eq('is_active', true);

    const map = new Map((products || []).map((p) => [p.id, p]));
    return guest
      .filter((g) => map.has(g.product_id))
      .map((g) => ({
        id: g.product_id,
        quantity: g.quantity,
        product: map.get(g.product_id),
      }));
  }

  const fallbackMap = new Map(FALLBACK_PRODUCTS.map((p) => [p.id, p]));
  return guest
    .filter((g) => fallbackMap.has(g.product_id))
    .map((g) => ({
      id: g.product_id,
      quantity: g.quantity,
      product: fallbackMap.get(g.product_id),
    }));
}

export async function refreshCartBadge() {
  const badge = document.getElementById('nav-cart-count');
  if (!badge) return;
  const items = await getCartItems();
  const totalQty = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  badge.textContent = String(totalQty);
}

export async function addToCart(productId, quantity = 1) {
  const qty = Math.max(1, Number(quantity) || 1);
  const supabase = getSupabase();
  const user = await getCurrentUser();

  if (supabase && user) {
    // Check live stock
    const { data: product, error: prodErr } = await supabase
      .from('products')
      .select('id, name, stock_quantity, is_active')
      .eq('id', productId)
      .single();

    if (prodErr || !product || !product.is_active) {
      showToast('This product is currently unavailable.', 'error');
      return false;
    }
    if (product.stock_quantity < qty) {
      showToast(`Only ${product.stock_quantity} unit(s) left in stock.`, 'error');
      return false;
    }

    const { data: existing } = await supabase
      .from('cart_items')
      .select('id, quantity')
      .eq('user_id', user.id)
      .eq('product_id', productId)
      .maybeSingle();

    const newQty = (existing?.quantity || 0) + qty;
    if (newQty > product.stock_quantity) {
      showToast(`Cannot exceed available stock (${product.stock_quantity}).`, 'error');
      return false;
    }

    if (existing) {
      const { error } = await supabase
        .from('cart_items')
        .update({ quantity: newQty })
        .eq('id', existing.id);
      if (error) {
        showToast(error.message, 'error');
        return false;
      }
    } else {
      const { error } = await supabase
        .from('cart_items')
        .insert({ user_id: user.id, product_id: productId, quantity: qty });
      if (error) {
        showToast(error.message, 'error');
        return false;
      }
    }

    await refreshCartBadge();
    showToast(`Added "${product.name}" to your cart`, 'success');
    return true;
  }

  // Guest fallback
  const guest = getGuestCart();
  const idx = guest.findIndex((i) => i.product_id === productId);
  if (idx >= 0) {
    guest[idx].quantity += qty;
  } else {
    guest.push({ product_id: productId, quantity: qty });
  }
  setGuestCart(guest);
  await refreshCartBadge();
  showToast('Added to cart. Login to save permanently across devices.', 'success');
  return true;
}

export async function updateCartQuantity(cartItemId, newQty) {
  const qty = Number(newQty);
  if (qty <= 0) {
    return removeCartItem(cartItemId);
  }

  const supabase = getSupabase();
  const user = await getCurrentUser();

  if (supabase && user) {
    const { data: row } = await supabase
      .from('cart_items')
      .select('id, product:products(stock_quantity, name)')
      .eq('id', cartItemId)
      .eq('user_id', user.id)
      .single();

    const prod = Array.isArray(row?.product) ? row.product[0] : row?.product;
    if (prod && qty > prod.stock_quantity) {
      showToast(`Only ${prod.stock_quantity} unit(s) available for ${prod.name}.`, 'error');
      return false;
    }

    const { error } = await supabase
      .from('cart_items')
      .update({ quantity: qty })
      .eq('id', cartItemId)
      .eq('user_id', user.id);

    if (error) {
      showToast(error.message, 'error');
      return false;
    }
  } else {
    const guest = getGuestCart();
    const item = guest.find((g) => g.product_id === cartItemId);
    if (item) item.quantity = qty;
    setGuestCart(guest);
  }

  await refreshCartBadge();
  return true;
}

export async function removeCartItem(cartItemId) {
  const supabase = getSupabase();
  const user = await getCurrentUser();

  if (supabase && user) {
    await supabase
      .from('cart_items')
      .delete()
      .eq('id', cartItemId)
      .eq('user_id', user.id);
  } else {
    const guest = getGuestCart().filter((g) => g.product_id !== cartItemId);
    setGuestCart(guest);
  }

  await refreshCartBadge();
  showToast('Item removed from cart', 'info');
  return true;
}

export function computeCartTotals(items) {
  let subtotal = 0;
  let savings = 0;
  let hasStockIssue = false;

  for (const item of items) {
    const p = item.product;
    const unitFinal = discountedPrice(p.price, p.discount_percent);
    subtotal += unitFinal * item.quantity;
    savings += (Number(p.price) - unitFinal) * item.quantity;
    if (p.stock_quantity < item.quantity) {
      hasStockIssue = true;
    }
  }

  subtotal = Number(subtotal.toFixed(2));
  savings = Number(savings.toFixed(2));
  const delivery = calculateDelivery(subtotal);
  const total = Number((subtotal + delivery).toFixed(2));

  return { subtotal, savings, delivery, total, hasStockIssue };
}

export async function renderCartPage() {
  const listEl = document.getElementById('cart-items-container');
  const summaryEl = document.getElementById('cart-summary-container');
  if (!listEl || !summaryEl) return;

  const base = getBasePath();
  listEl.innerHTML = '<div class="spinner"></div>';

  const items = await getCartItems();

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <h3>Your Solar Cart is Empty</h3>
        <p>Explore high-efficiency panels, hybrid inverters, lithium batteries, and complete solar kits.</p>
        <a href="${base}products.html" class="btn btn-primary">Browse Solar Products</a>
      </div>
    `;
    summaryEl.innerHTML = '';
    return;
  }

  const totals = computeCartTotals(items);

  listEl.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h2 style="margin:0;font-size:1.2rem;">Shopping Cart (${items.length} item${items.length > 1 ? 's' : ''})</h2>
        <a href="${base}products.html" class="btn btn-outline btn-sm">Continue Shopping</a>
      </div>
      ${items
        .map((item) => {
          const p = item.product;
          const unitFinal = discountedPrice(p.price, p.discount_percent);
          const lineTotal = unitFinal * item.quantity;
          const outOfStock = p.stock_quantity < item.quantity;

          return `
            <div class="cart-item-row">
              <img src="${resolveAssetUrl(p.image_url)}" alt="${escapeHtml(p.name)}" />
              <div>
                <a href="${base}product-details.html?slug=${encodeURIComponent(p.slug)}" style="font-weight:700;color:var(--navy-900);display:block;">
                  ${escapeHtml(p.name)}
                </a>
                <small style="color:var(--slate-500);">SKU: ${escapeHtml(p.sku)}</small>
                <div style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <strong>${formatINR(unitFinal)}</strong>
                  ${p.discount_percent > 0 ? `<span class="price-original">${formatINR(p.price)}</span>` : ''}
                  ${
                    outOfStock
                      ? `<span class="badge badge-red">Only ${p.stock_quantity} left in stock</span>`
                      : `<span class="stock-text stock-in">In Stock (${p.stock_quantity})</span>`
                  }
                </div>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px;">
                <div class="qty-control">
                  <button type="button" data-action="dec" data-id="${item.id}" data-qty="${item.quantity}">-</button>
                  <input type="number" min="1" max="${Math.max(1, p.stock_quantity)}" value="${item.quantity}" data-action="input" data-id="${item.id}" />
                  <button type="button" data-action="inc" data-id="${item.id}" data-qty="${item.quantity}">+</button>
                </div>
                <strong>${formatINR(lineTotal)}</strong>
                <button type="button" class="btn btn-sm btn-outline" style="color:var(--red-600);" data-action="remove" data-id="${item.id}">Remove</button>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  summaryEl.innerHTML = `
    <div class="summary-box">
      <h3 style="margin:0 0 14px;">Order Summary</h3>
      <div class="summary-row"><span>Subtotal</span><strong>${formatINR(totals.subtotal)}</strong></div>
      <div class="summary-row"><span>You Save</span><span style="color:var(--emerald-600);font-weight:700;">-${formatINR(totals.savings)}</span></div>
      <div class="summary-row">
        <span>Delivery Charges</span>
        <span>${totals.delivery === 0 ? '<strong style="color:var(--emerald-600);">FREE</strong>' : formatINR(totals.delivery)}</span>
      </div>
      ${
        totals.delivery > 0
          ? `<div class="alert alert-info" style="font-size:0.8rem;margin:10px 0;">Add ${formatINR(15000 - totals.subtotal)} more for FREE delivery!</div>`
          : ''
      }
      <div class="summary-row summary-total">
        <span>Total</span>
        <span>${formatINR(totals.total)}</span>
      </div>
      ${
        totals.hasStockIssue
          ? '<div class="alert alert-error" style="margin-top:12px;">Please adjust quantities to match available stock before checkout.</div>'
          : ''
      }
      <a href="${base}customer/checkout.html" class="btn btn-primary btn-lg btn-block" style="margin-top:14px;${totals.hasStockIssue ? 'pointer-events:none;opacity:0.5;' : ''}">
        Proceed to Checkout
      </a>
    </div>
  `;

  // Bind quantity & remove actions
  listEl.querySelectorAll('[data-action]').forEach((el) => {
    const action = el.dataset.action;
    const id = el.dataset.id;

    if (action === 'dec') {
      el.addEventListener('click', async () => {
        const next = Number(el.dataset.qty) - 1;
        await updateCartQuantity(id, next);
        await renderCartPage();
      });
    } else if (action === 'inc') {
      el.addEventListener('click', async () => {
        const next = Number(el.dataset.qty) + 1;
        await updateCartQuantity(id, next);
        await renderCartPage();
      });
    } else if (action === 'remove') {
      el.addEventListener('click', async () => {
        await removeCartItem(id);
        await renderCartPage();
      });
    } else if (action === 'input') {
      el.addEventListener('change', async () => {
        await updateCartQuantity(id, Number(el.value));
        await renderCartPage();
      });
    }
  });
}
