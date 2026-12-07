// ============================================================================
// SunGET Solar — Checkout, Address Selection & Razorpay / COD Payments
// ============================================================================

import { getUserProfile, requireAuth } from './auth.js';
import { computeCartTotals, getCartItems, refreshCartBadge } from './cart.js';
import {
  discountedPrice,
  escapeHtml,
  formatINR,
  getSupabase,
  showToast,
} from './supabase.js';

export async function fetchUserAddresses(userId) {
  const supabase = getSupabase();
  if (!supabase || !userId) return [];
  const { data } = await supabase
    .from('addresses')
    .select('*')
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  return data || [];
}

export async function initCheckoutPage() {
  const user = await requireAuth();
  if (!user) return;

  const supabase = getSupabase();
  const mainEl = document.getElementById('checkout-main');
  const summaryEl = document.getElementById('checkout-summary');
  if (!mainEl || !summaryEl) return;

  const [cartItems, addresses, profile] = await Promise.all([
    getCartItems(),
    fetchUserAddresses(user.id),
    getUserProfile(user.id),
  ]);

  if (cartItems.length === 0) {
    mainEl.innerHTML = `
      <div class="empty-state">
        <h3>No items in your cart</h3>
        <p>Add solar products to your cart before proceeding to checkout.</p>
        <a href="../products.html" class="btn btn-primary">Shop Solar Products</a>
      </div>
    `;
    summaryEl.innerHTML = '';
    return;
  }

  const totals = computeCartTotals(cartItems);
  let selectedAddressId = addresses[0]?.id || '';

  function renderAddressesSection() {
    const addrWrap = document.getElementById('checkout-address-list');
    if (!addrWrap) return;

    if (addresses.length === 0) {
      addrWrap.innerHTML = '<div class="alert alert-info">No saved addresses yet. Add a delivery address below.</div>';
      return;
    }

    addrWrap.innerHTML = `
      <div class="select-cards">
        ${addresses
          .map(
            (a) => `
            <label class="select-card">
              <input type="radio" name="delivery_address" value="${a.id}" ${a.id === selectedAddressId ? 'checked' : ''} />
              <div>
                <strong>${escapeHtml(a.label)} — ${escapeHtml(a.recipient_name)}</strong>
                ${a.is_default ? '<span class="badge badge-green" style="margin-left:6px;">Default</span>' : ''}
                <div style="font-size:0.88rem;color:var(--slate-600);margin-top:4px;">
                  ${escapeHtml(a.address_line1)}${a.address_line2 ? ', ' + escapeHtml(a.address_line2) : ''},
                  ${escapeHtml(a.city)}, ${escapeHtml(a.state)} - ${escapeHtml(a.postal_code)}
                </div>
                <div style="font-size:0.84rem;color:var(--slate-500);">Phone: ${escapeHtml(a.phone)}</div>
              </div>
            </label>
          `,
          )
          .join('')}
      </div>
    `;

    addrWrap.querySelectorAll('input[name="delivery_address"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        selectedAddressId = radio.value;
      });
    });
  }

  mainEl.innerHTML = `
    <div class="card" style="margin-bottom:20px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="margin:0;font-size:1.18rem;">1. Delivery Address</h2>
        <button type="button" id="toggle-new-addr-btn" class="btn btn-outline btn-sm">+ Add New Address</button>
      </div>
      <div id="checkout-address-list"></div>

      <form id="checkout-new-addr-form" style="display:${addresses.length === 0 ? 'block' : 'none'};margin-top:16px;padding-top:16px;border-top:1px solid var(--slate-200);">
        <h4 style="margin:0 0 12px;">Add Delivery Address</h4>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Address Label</label>
            <input class="form-control" name="label" value="Home" required />
          </div>
          <div class="form-group">
            <label class="form-label">Recipient Full Name</label>
            <input class="form-control" name="recipient_name" value="${escapeHtml(profile?.full_name || '')}" required />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Phone Number</label>
            <input class="form-control" name="phone" value="${escapeHtml(profile?.phone || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">PIN / Postal Code</label>
            <input class="form-control" name="postal_code" required />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Address Line 1</label>
          <input class="form-control" name="address_line1" placeholder="House/Plot No., Street, Sector" required />
        </div>
        <div class="form-group">
          <label class="form-label">Address Line 2 (Optional)</label>
          <input class="form-control" name="address_line2" placeholder="Landmark, Area" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">City</label>
            <input class="form-control" name="city" required />
          </div>
          <div class="form-group">
            <label class="form-label">State</label>
            <input class="form-control" name="state" required />
          </div>
        </div>
        <button type="submit" class="btn btn-navy btn-sm">Save Address</button>
      </form>
    </div>

    <div class="card">
      <h2 style="margin:0 0 14px;font-size:1.18rem;">2. Select Payment Method</h2>
      <div class="select-cards">
        <label class="select-card">
          <input type="radio" name="payment_method" value="UPI" checked />
          <div>
            <strong>UPI (Google Pay, PhonePe, Paytm, BHIM)</strong>
            <div style="font-size:0.84rem;color:var(--slate-500);">Instant verification via Razorpay secure gateway</div>
          </div>
        </label>
        <label class="select-card">
          <input type="radio" name="payment_method" value="CARD" />
          <div>
            <strong>Credit / Debit Card (Visa, Mastercard, RuPay)</strong>
            <div style="font-size:0.84rem;color:var(--slate-500);">256-bit encrypted card checkout with OTP verification</div>
          </div>
        </label>
        <label class="select-card">
          <input type="radio" name="payment_method" value="NETBANKING" />
          <div>
            <strong>Net Banking</strong>
            <div style="font-size:0.84rem;color:var(--slate-500);">All major Indian nationalized &amp; private banks</div>
          </div>
        </label>
        <label class="select-card">
          <input type="radio" name="payment_method" value="COD" />
          <div>
            <strong>Cash on Delivery (COD)</strong>
            <div style="font-size:0.84rem;color:var(--slate-500);">Pay via cash or UPI when solar products arrive at your doorstep</div>
          </div>
        </label>
      </div>

      <div class="form-group" style="margin-top:16px;">
        <label class="form-label" for="order-notes">Delivery / Installation Notes (Optional)</label>
        <textarea id="order-notes" class="form-control" rows="2" placeholder="Gate instructions, preferred delivery slot, or rooftop survey request..."></textarea>
      </div>
    </div>
  `;

  summaryEl.innerHTML = `
    <div class="summary-box">
      <h3 style="margin:0 0 12px;">Order Summary</h3>
      <div style="display:grid;gap:8px;margin-bottom:14px;max-height:240px;overflow-y:auto;">
        ${cartItems
          .map((item) => {
            const p = item.product;
            const line = discountedPrice(p.price, p.discount_percent) * item.quantity;
            return `
              <div style="display:flex;justify-content:space-between;gap:10px;font-size:0.88rem;border-bottom:1px solid var(--slate-100);padding-bottom:6px;">
                <span>${escapeHtml(p.name)} <strong>&times; ${item.quantity}</strong></span>
                <strong>${formatINR(line)}</strong>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="summary-row"><span>Subtotal</span><strong>${formatINR(totals.subtotal)}</strong></div>
      <div class="summary-row"><span>Discount Savings</span><span style="color:var(--emerald-600);">-${formatINR(totals.savings)}</span></div>
      <div class="summary-row">
        <span>Delivery Charges</span>
        <span>${totals.delivery === 0 ? '<strong style="color:var(--emerald-600);">FREE</strong>' : formatINR(totals.delivery)}</span>
      </div>
      <div class="summary-row summary-total">
        <span>Total Payable</span>
        <span>${formatINR(totals.total)}</span>
      </div>
      <div id="checkout-error-box" class="alert alert-error" style="display:none;margin-top:12px;"></div>
      <button type="button" id="place-order-btn" class="btn btn-primary btn-lg btn-block" style="margin-top:16px;" ${totals.hasStockIssue ? 'disabled' : ''}>
        Place Order
      </button>
      <p style="font-size:0.78rem;color:var(--slate-500);text-align:center;margin:10px 0 0;">
        Stock &amp; prices are verified securely on the server before order confirmation.
      </p>
    </div>
  `;

  renderAddressesSection();

  document.getElementById('toggle-new-addr-btn')?.addEventListener('click', () => {
    const form = document.getElementById('checkout-new-addr-form');
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
  });

  document.getElementById('checkout-new-addr-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.user_id = user.id;
    payload.is_default = addresses.length === 0;

    const { data: inserted, error } = await supabase
      .from('addresses')
      .insert(payload)
      .select()
      .single();

    if (error) {
      showToast(error.message, 'error');
      return;
    }
    addresses.unshift(inserted);
    selectedAddressId = inserted.id;
    e.target.reset();
    e.target.style.display = 'none';
    renderAddressesSection();
    showToast('Delivery address saved', 'success');
  });

  const placeBtn = document.getElementById('place-order-btn');
  const errBox = document.getElementById('checkout-error-box');

  function showErr(msg) {
    errBox.textContent = msg;
    errBox.style.display = 'block';
  }

  placeBtn?.addEventListener('click', async () => {
    errBox.style.display = 'none';
    if (!selectedAddressId) {
      showErr('Please select or add a delivery address.');
      return;
    }

    const paymentMethod = document.querySelector('input[name="payment_method"]:checked')?.value || 'COD';
    const notes = document.getElementById('order-notes')?.value.trim() || '';

    placeBtn.disabled = true;
    placeBtn.textContent = 'Processing Order...';

    try {
      if (paymentMethod === 'COD') {
        // Prefer Edge Function; fallback cleanly to atomic PostgreSQL RPC if Edge Function isn't deployed yet
        const { data: fnData, error: fnErr } = await supabase.functions.invoke('place-order', {
          body: { address_id: selectedAddressId, notes },
        });

        let result = fnData;
        if (fnErr) {
          const { data: rpcData, error: rpcErr } = await supabase.rpc('place_cod_order', {
            p_address_id: selectedAddressId,
            p_notes: notes,
          });
          if (rpcErr) throw new Error(rpcErr.message || fnErr.message);
          result = rpcData;
        }

        await refreshCartBadge();
        showToast(`Order ${result.order_number} confirmed!`, 'success');
        window.location.href = `./order-details.html?id=${encodeURIComponent(result.order_id)}&confirmed=1`;
        return;
      }

      // Online payment via Razorpay Checkout (UPI / Card / NetBanking)
      const { data: orderInit, error: initErr } = await supabase.functions.invoke('create-payment', {
        body: {
          address_id: selectedAddressId,
          payment_method: paymentMethod,
          notes,
        },
      });

      if (initErr || !orderInit?.razorpay_order_id) {
        throw new Error(
          initErr?.message ||
            orderInit?.error ||
            'Online payment Edge Function unavailable. Ensure create-payment is deployed with Razorpay keys, or select Cash on Delivery.',
        );
      }

      if (typeof window.Razorpay !== 'function') {
        throw new Error('Razorpay Checkout SDK failed to load. Please refresh and try again.');
      }

      const rzp = new window.Razorpay({
        key: orderInit.key_id || window.SUNGET_CONFIG?.RAZORPAY_KEY_ID,
        amount: orderInit.amount,
        currency: orderInit.currency || 'INR',
        name: 'SunGET Solar',
        description: `Solar Order ${orderInit.order_number}`,
        order_id: orderInit.razorpay_order_id,
        prefill: {
          name: profile?.full_name || '',
          email: user.email || '',
          contact: profile?.phone || '',
        },
        theme: { color: '#0b1f3a' },
        handler: async (response) => {
          try {
            const { data: verifyData, error: verifyErr } = await supabase.functions.invoke('verify-payment', {
              body: {
                order_id: orderInit.order_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });

            if (verifyErr || !verifyData?.verified) {
              throw new Error(verifyErr?.message || 'Signature verification failed');
            }

            await refreshCartBadge();
            showToast('Payment verified! Order confirmed.', 'success');
            window.location.href = `./order-details.html?id=${encodeURIComponent(orderInit.order_id)}&confirmed=1`;
          } catch (vErr) {
            showErr('Payment verification failed: ' + vErr.message);
            placeBtn.disabled = false;
            placeBtn.textContent = 'Place Order';
          }
        },
        modal: {
          ondismiss: () => {
            showToast('Payment window closed. Your order remains pending.', 'info');
            placeBtn.disabled = false;
            placeBtn.textContent = 'Place Order';
          },
        },
      });

      rzp.on('payment.failed', (resp) => {
        showErr(resp.error?.description || 'Payment failed at gateway.');
        placeBtn.disabled = false;
        placeBtn.textContent = 'Place Order';
      });

      rzp.open();
    } catch (err) {
      showErr(err.message || 'Unable to place order.');
      placeBtn.disabled = false;
      placeBtn.textContent = 'Place Order';
    }
  });
}
