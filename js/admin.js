// ============================================================================
// SunGET Solar — Admin & Staff Dashboard Portal
// ============================================================================

import { logoutUser, requireStaff } from './auth.js';
import {
  escapeHtml,
  formatDate,
  formatINR,
  getSupabase,
  paymentBadge,
  resolveAssetUrl,
  showToast,
  statusBadge,
} from './supabase.js';

export function initAdminSidebar(activeKey = '') {
  const sidebar = document.getElementById('admin-sidebar-slot');
  if (!sidebar) return;

  sidebar.innerHTML = `
    <aside class="admin-sidebar">
      <div class="admin-brand">
        <div>
          <span>SunGET Solar</span>
          <small>STAFF &amp; ADMIN PORTAL</small>
        </div>
      </div>
      <ul class="admin-nav">
        <li><a href="./index.html" class="${activeKey === 'dashboard' ? 'active' : ''}">Dashboard</a></li>
        <li><a href="./products.html" class="${activeKey === 'products' ? 'active' : ''}">Manage Products</a></li>
        <li><a href="./orders.html" class="${activeKey === 'orders' ? 'active' : ''}">Manage Orders</a></li>
        <li><a href="./customers.html" class="${activeKey === 'customers' ? 'active' : ''}">Manage Customers</a></li>
        <li><a href="./enquiries.html" class="${activeKey === 'enquiries' ? 'active' : ''}">Manage Enquiries</a></li>
      </ul>
      <div style="margin-top:auto;display:grid;gap:8px;">
        <a href="../index.html" class="btn btn-outline btn-sm" style="color:#fff;border-color:rgba(255,255,255,0.25);background:transparent;">View Storefront</a>
        <button type="button" id="admin-logout-btn" class="btn btn-primary btn-sm">Logout</button>
      </div>
    </aside>
  `;

  document.getElementById('admin-logout-btn')?.addEventListener('click', () => logoutUser());
}

// 1. Admin Overview Dashboard (admin/index.html)
export async function initAdminDashboard() {
  initAdminSidebar('dashboard');
  const auth = await requireStaff();
  if (!auth) return;

  const supabase = getSupabase();
  const kpiSlot = document.getElementById('admin-kpis');
  const recentOrdersSlot = document.getElementById('admin-recent-orders');
  const lowStockSlot = document.getElementById('admin-low-stock');

  const [
    { data: orders },
    { data: products },
    { data: enquiries },
    { data: customers },
  ] = await Promise.all([
    supabase.from('orders').select('*').order('created_at', { ascending: false }),
    supabase.from('products').select('id, name, sku, stock_quantity, price').order('stock_quantity', { ascending: true }),
    supabase.from('enquiries').select('id, status'),
    supabase.from('profiles').select('id'),
  ]);

  const paidRevenue = (orders || [])
    .filter((o) => o.order_status !== 'cancelled' && (o.payment_status === 'paid' || o.order_status === 'delivered'))
    .reduce((s, o) => s + Number(o.total_amount || 0), 0);

  const openEnquiries = (enquiries || []).filter((e) => e.status !== 'resolved').length;
  const lowStock = (products || []).filter((p) => p.stock_quantity <= 10);

  if (kpiSlot) {
    kpiSlot.innerHTML = `
      <div class="kpi-card"><span>Total Orders</span><strong>${orders?.length || 0}</strong></div>
      <div class="kpi-card"><span>Verified Revenue</span><strong>${formatINR(paidRevenue)}</strong></div>
      <div class="kpi-card"><span>Registered Customers</span><strong>${customers?.length || 0}</strong></div>
      <div class="kpi-card"><span>Open Enquiries</span><strong>${openEnquiries}</strong></div>
    `;
  }

  if (recentOrdersSlot) {
    const top5 = (orders || []).slice(0, 6);
    recentOrdersSlot.innerHTML = top5.length
      ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Order #</th><th>Date</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
            <tbody>
              ${top5
                .map(
                  (o) => `
                  <tr>
                    <td><a href="./orders.html" style="font-weight:700;color:var(--navy-700);">${escapeHtml(o.order_number)}</a></td>
                    <td>${formatDate(o.created_at)}</td>
                    <td><strong>${formatINR(o.total_amount)}</strong></td>
                    <td>${escapeHtml(o.payment_method)} ${paymentBadge(o.payment_status)}</td>
                    <td>${statusBadge(o.order_status)}</td>
                  </tr>
                `,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
      : '<p>No orders placed yet.</p>';
  }

  if (lowStockSlot) {
    lowStockSlot.innerHTML = lowStock.length
      ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>SKU</th><th>Product</th><th>Stock Left</th></tr></thead>
            <tbody>
              ${lowStock
                .slice(0, 6)
                .map(
                  (p) => `
                  <tr>
                    <td>${escapeHtml(p.sku)}</td>
                    <td>${escapeHtml(p.name)}</td>
                    <td><span class="badge ${p.stock_quantity <= 3 ? 'badge-red' : 'badge-amber'}">${p.stock_quantity}</span></td>
                  </tr>
                `,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
      : '<div class="alert alert-success">All solar products have healthy stock levels (&gt; 10 units).</div>';
  }
}

// 2. Manage Products + Storage Upload (admin/products.html)
export async function initAdminProducts() {
  initAdminSidebar('products');
  const auth = await requireStaff();
  if (!auth) return;

  const supabase = getSupabase();
  const tableSlot = document.getElementById('admin-products-table');
  const modal = document.getElementById('product-modal');
  const form = document.getElementById('product-form');
  const catSelect = document.getElementById('prod-category-select');

  const { data: categories } = await supabase.from('categories').select('*').order('display_order');
  if (catSelect && categories) {
    catSelect.innerHTML = categories
      .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
      .join('');
  }

  let products = [];

  async function loadProducts() {
    tableSlot.innerHTML = '<div class="spinner"></div>';
    const { data, error } = await supabase
      .from('products')
      .select('*, category:categories(name)')
      .order('created_at', { ascending: false });

    if (error) {
      tableSlot.innerHTML = `<div class="alert alert-error">${escapeHtml(error.message)}</div>`;
      return;
    }

    products = (data || []).map((p) => ({
      ...p,
      category: Array.isArray(p.category) ? p.category[0] : p.category,
    }));

    tableSlot.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Category</th>
              <th>Price</th>
              <th>Discount</th>
              <th>Stock</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${products
              .map(
                (p) => `
                <tr>
                  <td style="display:flex;align-items:center;gap:10px;">
                    <img src="${resolveAssetUrl(p.image_url)}" alt="" style="width:44px;height:36px;object-fit:cover;border-radius:6px;background:var(--slate-100);" />
                    <strong>${escapeHtml(p.name)}</strong>
                  </td>
                  <td>${escapeHtml(p.sku)}</td>
                  <td>${escapeHtml(p.category?.name || '—')}</td>
                  <td>${formatINR(p.price)}</td>
                  <td>${Number(p.discount_percent)}%</td>
                  <td><span class="badge ${p.stock_quantity <= 5 ? 'badge-red' : 'badge-green'}">${p.stock_quantity}</span></td>
                  <td>${p.is_active ? '<span class="badge badge-green">Active</span>' : '<span class="badge badge-slate">Hidden</span>'}</td>
                  <td>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-outline btn-sm" data-edit="${p.id}">Edit</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del="${p.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    tableSlot.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => openProductModal(products.find((x) => x.id === btn.dataset.edit)));
    });
    tableSlot.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this product permanently?')) return;
        const { error: delErr } = await supabase.from('products').delete().eq('id', btn.dataset.del);
        if (delErr) {
          showToast(delErr.message, 'error');
          return;
        }
        showToast('Product deleted', 'info');
        await loadProducts();
      });
    });
  }

  function openProductModal(product = null) {
    form.reset();
    document.getElementById('product-modal-title').textContent = product ? 'Edit Product' : 'Add New Solar Product';
    form.elements['id'].value = product?.id || '';
    form.elements['name'].value = product?.name || '';
    form.elements['sku'].value = product?.sku || '';
    form.elements['category_id'].value = product?.category_id || (categories?.[0]?.id || '');
    form.elements['price'].value = product?.price || '';
    form.elements['discount_percent'].value = product?.discount_percent ?? 0;
    form.elements['stock_quantity'].value = product?.stock_quantity ?? 10;
    form.elements['image_url'].value = product?.image_url || '';
    form.elements['description'].value = product?.description || '';
    form.elements['specifications'].value = product?.specifications ? JSON.stringify(product.specifications, null, 2) : '{"Power":"","Warranty":""}';
    form.elements['is_featured'].checked = Boolean(product?.is_featured);
    form.elements['is_bestseller'].checked = Boolean(product?.is_bestseller);
    form.elements['is_active'].checked = product ? Boolean(product.is_active) : true;
    modal.classList.add('open');
  }

  document.getElementById('add-product-btn')?.addEventListener('click', () => openProductModal(null));
  document.getElementById('close-product-modal')?.addEventListener('click', () => modal.classList.remove('open'));

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const id = fd.get('id');
    const name = String(fd.get('name')).trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + String(fd.get('sku')).toLowerCase().replace(/[^a-z0-9]/g, '');

    let specsJson = {};
    try {
      const rawSpecs = String(fd.get('specifications') || '{}').trim();
      specsJson = rawSpecs ? JSON.parse(rawSpecs) : {};
    } catch {
      showToast('Specifications must be valid JSON.', 'error');
      return;
    }

    let imageUrl = String(fd.get('image_url') || '').trim();
    const file = form.elements['image_file']?.files?.[0];
    if (file) {
      const ext = file.name.split('.').pop();
      const filePath = `products/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('product-images')
        .upload(filePath, file, { upsert: true });

      if (uploadErr) {
        showToast('Image upload failed: ' + uploadErr.message, 'error');
        return;
      }
      const { data: pub } = supabase.storage.from('product-images').getPublicUrl(filePath);
      imageUrl = pub.publicUrl;
    }

    const payload = {
      name,
      slug,
      sku: String(fd.get('sku')).trim(),
      category_id: fd.get('category_id'),
      price: Number(fd.get('price')),
      discount_percent: Number(fd.get('discount_percent') || 0),
      stock_quantity: Number(fd.get('stock_quantity') || 0),
      image_url: imageUrl || 'assets/images/products/panel-mono-550.svg',
      description: String(fd.get('description') || ''),
      specifications: specsJson,
      is_featured: form.elements['is_featured'].checked,
      is_bestseller: form.elements['is_bestseller'].checked,
      is_active: form.elements['is_active'].checked,
    };

    const { error } = id
      ? await supabase.from('products').update(payload).eq('id', id)
      : await supabase.from('products').insert(payload);

    if (error) {
      showToast(error.message, 'error');
      return;
    }

    modal.classList.remove('open');
    showToast(id ? 'Product updated' : 'Product created', 'success');
    await loadProducts();
  });

  await loadProducts();
}

// 3. Manage Orders & COD Payment Status (admin/orders.html)
export async function initAdminOrders() {
  initAdminSidebar('orders');
  const auth = await requireStaff();
  if (!auth) return;

  const supabase = getSupabase();
  const tableSlot = document.getElementById('admin-orders-table');
  const filterSelect = document.getElementById('admin-order-filter');

  async function loadOrders() {
    tableSlot.innerHTML = '<div class="spinner"></div>';
    let query = supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    const statusFilter = filterSelect?.value;
    if (statusFilter) query = query.eq('order_status', statusFilter);

    const { data: orders, error } = await query;
    if (error) {
      tableSlot.innerHTML = `<div class="alert alert-error">${escapeHtml(error.message)}</div>`;
      return;
    }

    tableSlot.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Order #</th>
              <th>Customer</th>
              <th>Total</th>
              <th>Method</th>
              <th>Payment Status</th>
              <th>Order Status</th>
              <th>Update</th>
            </tr>
          </thead>
          <tbody>
            ${(orders || [])
              .map((o) => {
                const addr = o.shipping_address || {};
                return `
                  <tr>
                    <td><strong>${escapeHtml(o.order_number)}</strong><br/><small style="color:var(--slate-500);">${formatDate(o.created_at)}</small></td>
                    <td>${escapeHtml(addr.recipient_name || 'Customer')}<br/><small>${escapeHtml(addr.city || '')} (${escapeHtml(addr.phone || '')})</small></td>
                    <td><strong>${formatINR(o.total_amount)}</strong></td>
                    <td>${escapeHtml(o.payment_method)}</td>
                    <td>
                      <select class="form-control" style="padding:5px 8px;min-width:115px;" data-pay-order="${o.id}">
                        ${['pending', 'paid', 'failed', 'refund_pending', 'refunded']
                          .map((st) => `<option value="${st}" ${o.payment_status === st ? 'selected' : ''}>${st}</option>`)
                          .join('')}
                      </select>
                    </td>
                    <td>
                      <select class="form-control" style="padding:5px 8px;min-width:125px;" data-status-order="${o.id}">
                        ${['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled']
                          .map((st) => `<option value="${st}" ${o.order_status === st ? 'selected' : ''}>${st}</option>`)
                          .join('')}
                      </select>
                    </td>
                    <td>
                      <button type="button" class="btn btn-navy btn-sm" data-save-order="${o.id}">Save</button>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    tableSlot.querySelectorAll('[data-save-order]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const orderId = btn.dataset.saveOrder;
        const newOrderStatus = tableSlot.querySelector(`[data-status-order="${orderId}"]`).value;
        const newPayStatus = tableSlot.querySelector(`[data-pay-order="${orderId}"]`).value;

        const { error: updErr } = await supabase
          .from('orders')
          .update({ order_status: newOrderStatus, payment_status: newPayStatus })
          .eq('id', orderId);

        if (updErr) {
          showToast(updErr.message, 'error');
          return;
        }

        await supabase
          .from('payments')
          .update({ status: newPayStatus })
          .eq('order_id', orderId);

        await supabase.from('order_status_history').insert({
          order_id: orderId,
          status: newOrderStatus,
          note: `Updated by staff (Order: ${newOrderStatus}, Payment: ${newPayStatus})`,
          changed_by: auth.user.id,
        });

        showToast('Order updated', 'success');
      });
    });
  }

  filterSelect?.addEventListener('change', loadOrders);
  await loadOrders();
}

// 4. Manage Customers & Staff Roles (admin/customers.html)
export async function initAdminCustomers() {
  initAdminSidebar('customers');
  const auth = await requireStaff();
  if (!auth) return;

  const supabase = getSupabase();
  const slot = document.getElementById('admin-customers-table');
  slot.innerHTML = '<div class="spinner"></div>';

  const [{ data: profiles }, { data: roles }, { data: orders }] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: false }),
    supabase.from('user_roles').select('*'),
    supabase.from('orders').select('user_id, total_amount'),
  ]);

  const roleMap = new Map((roles || []).map((r) => [r.user_id, r.role]));
  const orderStats = new Map();
  for (const o of orders || []) {
    const prev = orderStats.get(o.user_id) || { count: 0, spent: 0 };
    prev.count += 1;
    prev.spent += Number(o.total_amount || 0);
    orderStats.set(o.user_id, prev);
  }

  const isAdmin = auth.role === 'admin';

  slot.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Orders</th>
            <th>Total Spent</th>
            <th>Role</th>
            ${isAdmin ? '<th>Change Role</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${(profiles || [])
            .map((p) => {
              const r = roleMap.get(p.id) || 'customer';
              const st = orderStats.get(p.id) || { count: 0, spent: 0 };
              return `
                <tr>
                  <td><strong>${escapeHtml(p.full_name || '—')}</strong></td>
                  <td>${escapeHtml(p.email)}</td>
                  <td>${escapeHtml(p.phone || '—')}</td>
                  <td>${st.count}</td>
                  <td>${formatINR(st.spent)}</td>
                  <td><span class="badge ${r === 'admin' ? 'badge-amber' : r === 'staff' ? 'badge-blue' : 'badge-slate'}">${escapeHtml(r.toUpperCase())}</span></td>
                  ${
                    isAdmin
                      ? `
                        <td>
                          <select class="form-control" style="padding:5px 8px;width:120px;" data-role-user="${p.id}">
                            ${['customer', 'staff', 'admin']
                              .map((opt) => `<option value="${opt}" ${r === opt ? 'selected' : ''}>${opt}</option>`)
                              .join('')}
                          </select>
                        </td>
                      `
                      : ''
                  }
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  if (isAdmin) {
    slot.querySelectorAll('[data-role-user]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const userId = sel.dataset.roleUser;
        const { error } = await supabase
          .from('user_roles')
          .upsert({ user_id: userId, role: sel.value }, { onConflict: 'user_id' });
        if (error) showToast(error.message, 'error');
        else showToast('User role updated', 'success');
      });
    });
  }
}

// 5. Manage Customer Enquiries (admin/enquiries.html)
export async function initAdminEnquiries() {
  initAdminSidebar('enquiries');
  const auth = await requireStaff();
  if (!auth) return;

  const supabase = getSupabase();
  const slot = document.getElementById('admin-enquiries-table');
  slot.innerHTML = '<div class="spinner"></div>';

  const { data: enquiries, error } = await supabase
    .from('enquiries')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    slot.innerHTML = `<div class="alert alert-error">${escapeHtml(error.message)}</div>`;
    return;
  }

  slot.innerHTML = enquiries?.length
    ? `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Type &amp; Subject</th>
              <th>Message</th>
              <th>Status</th>
              <th>Staff Notes</th>
              <th>Save</th>
            </tr>
          </thead>
          <tbody>
            ${enquiries
              .map(
                (e) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(e.name)}</strong><br/>
                    <small>${escapeHtml(e.email)}</small><br/>
                    <small>${escapeHtml(e.phone)}</small>
                  </td>
                  <td><span class="badge badge-blue">${escapeHtml(e.enquiry_type)}</span><br/><strong>${escapeHtml(e.subject)}</strong></td>
                  <td style="max-width:260px;">${escapeHtml(e.message)}</td>
                  <td>
                    <select class="form-control" style="padding:5px 8px;min-width:120px;" data-enq-status="${e.id}">
                      ${['new', 'in_progress', 'resolved']
                        .map((s) => `<option value="${s}" ${e.status === s ? 'selected' : ''}>${s}</option>`)
                        .join('')}
                    </select>
                  </td>
                  <td>
                    <input class="form-control" style="min-width:170px;" value="${escapeHtml(e.staff_notes || '')}" data-enq-note="${e.id}" placeholder="Add follow-up note..." />
                  </td>
                  <td>
                    <button type="button" class="btn btn-navy btn-sm" data-save-enq="${e.id}">Save</button>
                  </td>
                </tr>
              `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
    : '<div class="empty-state"><h3>No enquiries yet</h3><p>Customer enquiries submitted from Contact Us will appear here.</p></div>';

  slot.querySelectorAll('[data-save-enq]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.saveEnq;
      const status = slot.querySelector(`[data-enq-status="${id}"]`).value;
      const staffNotes = slot.querySelector(`[data-enq-note="${id}"]`).value;

      const { error: updErr } = await supabase
        .from('enquiries')
        .update({ status, staff_notes: staffNotes })
        .eq('id', id);

      if (updErr) showToast(updErr.message, 'error');
      else showToast('Enquiry updated', 'success');
    });
  });
}
