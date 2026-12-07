// ============================================================================
// SunGET Solar — Authentication, Session & Profile Management
// ============================================================================

import {
  escapeHtml,
  getBasePath,
  getSupabase,
  isSupabaseConfigured,
  showToast,
} from './supabase.js';

export async function getCurrentSession() {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session || null;
}

export async function getCurrentUser() {
  const session = await getCurrentSession();
  return session?.user || null;
}

export async function getUserProfile(userId) {
  const supabase = getSupabase();
  if (!supabase || !userId) return null;
  const { data } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  return data || null;
}

export async function getUserRole(userId) {
  const supabase = getSupabase();
  if (!supabase || !userId) return 'customer';
  const { data } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .single();
  return data?.role || 'customer';
}

// Merge any guest cart items saved prior to login into Supabase cart_items
export async function syncGuestCartToSupabase(userId) {
  const supabase = getSupabase();
  if (!supabase || !userId) return;

  const raw = localStorage.getItem('sunget_guest_cart');
  if (!raw) return;

  try {
    const guestItems = JSON.parse(raw);
    if (!Array.isArray(guestItems) || guestItems.length === 0) {
      localStorage.removeItem('sunget_guest_cart');
      return;
    }

    for (const item of guestItems) {
      if (!item.product_id || !item.quantity) continue;
      const { data: existing } = await supabase
        .from('cart_items')
        .select('id, quantity')
        .eq('user_id', userId)
        .eq('product_id', item.product_id)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('cart_items')
          .update({ quantity: Math.min(100, existing.quantity + item.quantity) })
          .eq('id', existing.id);
      } else {
        await supabase
          .from('cart_items')
          .insert({ user_id: userId, product_id: item.product_id, quantity: item.quantity });
      }
    }
    localStorage.removeItem('sunget_guest_cart');
  } catch {
    localStorage.removeItem('sunget_guest_cart');
  }
}

export async function updateNavbarAuth() {
  const slot = document.getElementById('nav-auth-slot');
  if (!slot) return;

  const base = getBasePath();
  const user = await getCurrentUser();

  if (!user) {
    slot.innerHTML = `
      <a href="${base}auth/login.html" class="btn btn-outline btn-sm">Login</a>
      <a href="${base}auth/register.html" class="btn btn-primary btn-sm">Register</a>
    `;
    return;
  }

  const [profile, role] = await Promise.all([
    getUserProfile(user.id),
    getUserRole(user.id),
  ]);

  const displayName = (profile?.full_name || user.email || 'Account').split(' ')[0];
  const isStaff = role === 'staff' || role === 'admin';

  slot.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;">
      ${isStaff ? `<a href="${base}admin/index.html" class="btn btn-navy btn-sm">Admin</a>` : ''}
      <a href="${base}customer/account.html" class="btn btn-outline btn-sm">
        Hi, ${escapeHtml(displayName)}
      </a>
      <button type="button" id="nav-logout-btn" class="btn btn-sm btn-outline">Logout</button>
    </div>
  `;

  document.getElementById('nav-logout-btn')?.addEventListener('click', () => logoutUser());
}

export async function registerUser({ fullName, email, phone, password }) {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase is not configured. Please update js/config.js first.');
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        phone,
      },
    },
  });

  if (error) throw error;

  // Ensure profile row is updated if session is immediately active
  if (data.user && data.session) {
    await supabase.from('profiles').upsert({
      id: data.user.id,
      full_name: fullName,
      email,
      phone,
    });
    await syncGuestCartToSupabase(data.user.id);
  }

  return data;
}

export async function loginUser({ email, password }) {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase is not configured. Please update js/config.js first.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;
  if (data.user) {
    await syncGuestCartToSupabase(data.user.id);
  }
  return data;
}

export async function logoutUser() {
  const supabase = getSupabase();
  const base = getBasePath();
  if (supabase) {
    await supabase.auth.signOut();
  }
  showToast('Logged out successfully', 'info');
  window.location.href = `${base}index.html`;
}

export async function requestPasswordReset(email) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured.');

  const redirectTo = new URL(`${getBasePath()}auth/forgot-password.html`, window.location.href).href;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

export async function updatePassword(newPassword) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function requireAuth() {
  const base = getBasePath();
  if (!isSupabaseConfigured()) {
    window.location.href = `${base}auth/login.html?reason=config`;
    return null;
  }
  const user = await getCurrentUser();
  if (!user) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = `${base}auth/login.html?next=${next}`;
    return null;
  }
  return user;
}

export async function requireStaff() {
  const base = getBasePath();
  const user = await requireAuth();
  if (!user) return null;

  const role = await getUserRole(user.id);
  if (role !== 'staff' && role !== 'admin') {
    showToast('Access denied. Staff or Admin permissions required.', 'error');
    window.location.href = `${base}customer/account.html`;
    return null;
  }
  return { user, role };
}

export async function renderCustomerSidebar(activeKey = '') {
  const base = getBasePath();
  const slot = document.getElementById('customer-sidebar-slot');
  if (!slot) return;

  const user = await getCurrentUser();
  const profile = user ? await getUserProfile(user.id) : null;

  slot.innerHTML = `
    <aside class="portal-sidebar">
      <div class="portal-user-badge">
        <strong>${escapeHtml(profile?.full_name || 'Customer Account')}</strong>
        <span>${escapeHtml(user?.email || '')}</span>
      </div>
      <ul class="portal-nav">
        <li><a href="${base}customer/account.html" class="${activeKey === 'account' ? 'active' : ''}">Dashboard</a></li>
        <li><a href="${base}customer/orders.html" class="${activeKey === 'orders' ? 'active' : ''}">My Orders</a></li>
        <li><a href="${base}customer/cart.html" class="${activeKey === 'cart' ? 'active' : ''}">Shopping Cart</a></li>
        <li><a href="${base}customer/addresses.html" class="${activeKey === 'addresses' ? 'active' : ''}">My Addresses</a></li>
        <li><a href="${base}customer/profile.html" class="${activeKey === 'profile' ? 'active' : ''}">Profile &amp; Security</a></li>
      </ul>
      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--slate-200);">
        <button type="button" id="sidebar-logout-btn" class="btn btn-outline btn-sm btn-block">Sign Out</button>
      </div>
    </aside>
  `;

  document.getElementById('sidebar-logout-btn')?.addEventListener('click', () => logoutUser());
}
