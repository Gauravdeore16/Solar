// ============================================================================
// SunGET Solar — Customer Orders, Tracking Timeline, Cancellation & Invoice
// ============================================================================

import { requireAuth } from './auth.js';
import {
  escapeHtml,
  formatDate,
  formatINR,
  getSupabase,
  paymentBadge,
  showToast,
  statusBadge,
} from './supabase.js';

export async function renderOrdersPage() {
  const user = await requireAuth();
  if (!user) return;

  const container = document.getElementById('orders-list-container');
  if (!container) return;

  const supabase = getSupabase();
  container.innerHTML = '<div class="spinner"></div>';

  const { data: orders, error } = await supabase
    .from('orders')
    .select('*, order_items(count)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    container.innerHTML = `<div class="alert alert-error">${escapeHtml(error.message)}</div>`;
    return;
  }

  if (!orders || orders.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No Orders Yet</h3>
        <p>Once you order solar panels, inverters, or accessories, your order tracking &amp; invoices will appear here.</p>
        <a href="../products.html" class="btn btn-primary">Explore Solar Store</a>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="card">
      <h2 style="margin:0 0 16px;font-size:1.25rem;">My Orders (${orders.length})</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Order #</th>
              <th>Date</th>
              <th>Payment</th>
              <th>Order Status</th>
              <th>Total</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${orders
              .map(
                (o) => `
                <tr>
                  <td><strong>${escapeHtml(o.order_number)}</strong></td>
                  <td>${formatDate(o.created_at)}</td>
                  <td>${escapeHtml(o.payment_method)} &bull; ${paymentBadge(o.payment_status)}</td>
                  <td>${statusBadge(o.order_status)}</td>
                  <td><strong>${formatINR(o.total_amount)}</strong></td>
                  <td>
                    <a href="./order-details.html?id=${encodeURIComponent(o.id)}" class="btn btn-outline btn-sm">View / Track</a>
                  </td>
                </tr>
              `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export async function renderOrderDetailsPage() {
  const user = await requireAuth();
  if (!user) return;

  const container = document.getElementById('order-details-container');
  if (!container) return;

  const params = new URLSearchParams(window.location.search);
  const orderId = params.get('id');
  const confirmed = params.get('confirmed') === '1';

  if (!orderId) {
    container.innerHTML = '<div class="alert alert-error">Missing order ID.</div>';
    return;
  }

  const supabase = getSupabase();
  container.innerHTML = '<div class="spinner"></div>';

  const [{ data: order, error }, { data: items }, { data: history }, { data: payments }] = await Promise.all([
    supabase.from('orders').select('*').eq('id', orderId).eq('user_id', user.id).single(),
    supabase.from('order_items').select('*').eq('order_id', orderId),
    supabase.from('order_status_history').select('*').eq('order_id', orderId).order('created_at', { ascending: true }),
    supabase.from('payments').select('*').eq('order_id', orderId).order('created_at', { ascending: false }),
  ]);

  if (error || !order) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Order Not Found</h3>
        <p>This order does not exist or belongs to another account.</p>
        <a href="./orders.html" class="btn btn-primary">Back to My Orders</a>
      </div>
    `;
    return;
  }

  const addr = order.shipping_address || {};
  const canCancel = !['shipped', 'delivered', 'cancelled'].includes(order.order_status);
  const latestPayment = payments?.[0];

  container.innerHTML = `
    ${
      confirmed
        ? `<div class="alert alert-success no-print">
            <strong>Thank you! Order ${escapeHtml(order.order_number)} is confirmed.</strong>
            Your order confirmation &amp; invoice are ready below.
          </div>`
        : ''
    }

    <div class="invoice-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;border-bottom:2px solid var(--slate-200);padding-bottom:18px;margin-bottom:20px;">
        <div>
          <span style="font-size:0.78rem;font-weight:800;color:var(--amber-600);letter-spacing:0.06em;">TAX INVOICE / ORDER RECEIPT</span>
          <h2 style="margin:4px 0 4px;">Order #${escapeHtml(order.order_number)}</h2>
          <span style="color:var(--slate-500);font-size:0.88rem;">Placed on ${formatDate(order.created_at)}</span>
        </div>
        <div style="text-align:right;" class="no-print">
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
            <button type="button" id="print-invoice-btn" class="btn btn-outline btn-sm">Print / Save PDF Receipt</button>
            ${canCancel ? '<button type="button" id="cancel-order-btn" class="btn btn-danger btn-sm">Cancel Order</button>' : ''}
          </div>
          <div style="margin-top:8px;">
            Order: ${statusBadge(order.order_status)} &nbsp; Payment: ${paymentBadge(order.payment_status)}
          </div>
        </div>
      </div>

      <div class="form-row" style="margin-bottom:22px;">
        <div>
          <h4 style="margin:0 0 6px;color:var(--slate-500);font-size:0.8rem;text-transform:uppercase;">Delivery Address</h4>
          <strong>${escapeHtml(addr.recipient_name || '')}</strong> (${escapeHtml(addr.label || 'Delivery')})<br/>
          ${escapeHtml(addr.address_line1 || '')}${addr.address_line2 ? ', ' + escapeHtml(addr.address_line2) : ''}<br/>
          ${escapeHtml(addr.city || '')}, ${escapeHtml(addr.state || '')} - ${escapeHtml(addr.postal_code || '')}<br/>
          Phone: ${escapeHtml(addr.phone || '')}
        </div>
        <div>
          <h4 style="margin:0 0 6px;color:var(--slate-500);font-size:0.8rem;text-transform:uppercase;">Payment &amp; Billing</h4>
          Method: <strong>${escapeHtml(order.payment_method)}</strong><br/>
          Status: ${paymentBadge(order.payment_status)}<br/>
          ${latestPayment?.gateway_payment_id ? `Transaction ID: <code>${escapeHtml(latestPayment.gateway_payment_id)}</code><br/>` : ''}
          Seller: SunGET Solar Energy Pvt. Ltd. (GSTIN: 06AABCS1429B1Z5)
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Unit Price</th>
              <th>Qty</th>
              <th>Line Total</th>
            </tr>
          </thead>
          <tbody>
            ${(items || [])
              .map(
                (i) => `
                <tr>
                  <td><strong>${escapeHtml(i.product_name)}</strong></td>
                  <td>${escapeHtml(i.product_sku)}</td>
                  <td>${formatINR(i.final_unit_price)}</td>
                  <td>${i.quantity}</td>
                  <td><strong>${formatINR(i.line_total)}</strong></td>
                </tr>
              `,
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div style="max-width:340px;margin-left:auto;margin-top:18px;">
        <div class="summary-row"><span>Subtotal</span><strong>${formatINR(order.subtotal)}</strong></div>
        <div class="summary-row"><span>Delivery Charges</span><strong>${Number(order.delivery_charge) === 0 ? 'FREE' : formatINR(order.delivery_charge)}</strong></div>
        <div class="summary-row summary-total"><span>Grand Total</span><span>${formatINR(order.total_amount)}</span></div>
      </div>
    </div>

    <div class="card no-print" style="margin-top:22px;">
      <h3 style="margin:0 0 10px;">Order Tracking History</h3>
      <ul class="timeline">
        ${(history || [])
          .map(
            (h) => `
            <li>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                ${statusBadge(h.status)}
                <small style="color:var(--slate-500);">${formatDate(h.created_at)}</small>
              </div>
              <p style="margin:4px 0 0;color:var(--slate-700);font-size:0.9rem;">${escapeHtml(h.note || '')}</p>
            </li>
          `,
          )
          .join('')}
      </ul>
    </div>
  `;

  document.getElementById('print-invoice-btn')?.addEventListener('click', () => window.print());

  document.getElementById('cancel-order-btn')?.addEventListener('click', async () => {
    const reason = prompt('Please enter a reason for cancelling this order:', 'Changed mind / ordered by mistake');
    if (reason === null) return;

    const btn = document.getElementById('cancel-order-btn');
    btn.disabled = true;
    btn.textContent = 'Cancelling...';

    try {
      const { error: fnErr } = await supabase.functions.invoke('cancel-order', {
        body: { order_id: order.id, reason },
      });

      if (fnErr) {
        const { error: rpcErr } = await supabase.rpc('cancel_my_order', {
          p_order_id: order.id,
          p_reason: reason,
        });
        if (rpcErr) throw new Error(rpcErr.message || fnErr.message);
      }

      showToast('Order cancelled and stock restored.', 'info');
      await renderOrderDetailsPage();
    } catch (err) {
      showToast(err.message || 'Unable to cancel order.', 'error');
      btn.disabled = false;
      btn.textContent = 'Cancel Order';
    }
  });
}
