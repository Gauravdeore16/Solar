// ============================================================================
// SunGET Solar — Supabase Client & Shared UI Helpers
// ============================================================================

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const cfg = window.SUNGET_CONFIG || {};

export function isSupabaseConfigured() {
  return (
    Boolean(cfg.SUPABASE_URL) &&
    Boolean(cfg.SUPABASE_ANON_KEY) &&
    !cfg.SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
    !cfg.SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

let _client = null;

export function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!_client) {
    _client = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return _client;
}

// Determine relative base prefix ('./' or '../') based on folder depth
export function getBasePath() {
  const path = window.location.pathname;
  if (/\/(auth|customer|admin)\//.test(path)) {
    return '../';
  }
  return './';
}

export function resolveAssetUrl(url) {
  if (!url) return `${getBasePath()}assets/images/products/panel-mono-550.svg`;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  return `${getBasePath()}${url.replace(/^\.?\//, '')}`;
}

export function formatINR(amount) {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function discountedPrice(price, discountPercent) {
  const p = Number(price || 0);
  const d = Number(discountPercent || 0);
  return Number((p * (1 - d / 100)).toFixed(2));
}

export function calculateDelivery(subtotal) {
  if (subtotal <= 0) return 0;
  const threshold = Number(cfg.FREE_SHIPPING_THRESHOLD ?? 15000);
  const flat = Number(cfg.FLAT_DELIVERY_CHARGE ?? 499);
  return subtotal >= threshold ? 0 : flat;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3600);
}

export function statusBadge(status) {
  const s = String(status || 'pending').toLowerCase();
  const map = {
    pending: 'badge-amber',
    confirmed: 'badge-blue',
    processing: 'badge-blue',
    shipped: 'badge-amber',
    delivered: 'badge-green',
    cancelled: 'badge-red',
    new: 'badge-amber',
    in_progress: 'badge-blue',
    resolved: 'badge-green',
  };
  const cls = map[s] || 'badge-slate';
  return `<span class="badge ${cls}">${escapeHtml(s.replace(/_/g, ' ').toUpperCase())}</span>`;
}

export function paymentBadge(status) {
  const s = String(status || 'pending').toLowerCase();
  const map = {
    paid: 'badge-green',
    pending: 'badge-amber',
    failed: 'badge-red',
    refund_pending: 'badge-amber',
    refunded: 'badge-slate',
  };
  const cls = map[s] || 'badge-slate';
  return `<span class="badge ${cls}">${escapeHtml(s.replace(/_/g, ' ').toUpperCase())}</span>`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Render shared header & footer into pages that include #site-header / #site-footer
export function initSharedLayout(activePage = '') {
  const base = getBasePath();

  if (!isSupabaseConfigured() && !document.getElementById('config-warning-banner')) {
    const banner = document.createElement('div');
    banner.id = 'config-warning-banner';
    banner.className = 'config-banner no-print';
    banner.innerHTML =
      'Preview mode: Connect your Supabase project in <code>js/config.js</code> and run <code>supabase/migrations/schema.sql</code> to enable live authentication, persistent cart, checkout & admin portal.';
    document.body.prepend(banner);
  }

  const headerEl = document.getElementById('site-header');
  if (headerEl) {
    headerEl.innerHTML = `
      <div class="top-strip">
        <div class="container">
          <span><strong>SunGET Solar</strong> — Pan-India Delivery &amp; Certified Rooftop Installation</span>
          <span>Free shipping on orders above ₹15,000 | Helpline: +91 98765 43210</span>
        </div>
      </div>
      <header class="site-header">
        <div class="container navbar">
          <a href="${base}index.html" class="brand-logo" aria-label="SunGET Solar Home">
            <img src="${base}assets/logo/sunget-logo.svg" alt="SunGET Solar" />
          </a>

          <ul class="nav-links" id="primary-nav">
            <li><a href="${base}index.html" class="${activePage === 'home' ? 'active' : ''}">Home</a></li>
            <li><a href="${base}products.html" class="${activePage === 'products' ? 'active' : ''}">Products</a></li>
            <li><a href="${base}about.html" class="${activePage === 'about' ? 'active' : ''}">About Us</a></li>
            <li><a href="${base}contact.html" class="${activePage === 'contact' ? 'active' : ''}">Contact</a></li>
          </ul>

          <div class="nav-actions">
            <a href="${base}customer/cart.html" class="cart-btn" aria-label="Shopping Cart">
              <span>Cart</span>
              <span class="cart-badge" id="nav-cart-count">0</span>
            </a>
            <div id="nav-auth-slot">
              <a href="${base}auth/login.html" class="btn btn-outline btn-sm">Login</a>
              <a href="${base}auth/register.html" class="btn btn-primary btn-sm">Register</a>
            </div>
            <button type="button" class="mobile-toggle" id="mobile-nav-toggle" aria-label="Toggle Menu">☰</button>
          </div>
        </div>
      </header>
    `;

    const toggle = document.getElementById('mobile-nav-toggle');
    const nav = document.getElementById('primary-nav');
    if (toggle && nav) {
      toggle.addEventListener('click', () => nav.classList.toggle('open'));
    }
  }

  const footerEl = document.getElementById('site-footer');
  if (footerEl) {
    footerEl.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div>
              <h4 style="color:#f59e0b;font-size:1.25rem;">SunGET Solar</h4>
              <p style="font-size:0.9rem;color:#94a3b8;margin-top:0;">
                India's trusted online solar marketplace for Tier-1 Mono PERC panels, hybrid MPPT inverters, LiFePO4 batteries, solar water heaters, and installation kits.
              </p>
            </div>
            <div>
              <h4>Shop Solar</h4>
              <ul class="footer-links">
                <li><a href="${base}products.html?category=solar-panels">Solar Panels</a></li>
                <li><a href="${base}products.html?category=solar-inverters">Solar Inverters</a></li>
                <li><a href="${base}products.html?category=solar-batteries">Solar Batteries</a></li>
                <li><a href="${base}products.html?category=solar-water-heaters">Solar Water Heaters</a></li>
                <li><a href="${base}products.html?category=solar-street-lights">Solar Street Lights</a></li>
                <li><a href="${base}products.html?category=solar-accessories">Solar Accessories</a></li>
              </ul>
            </div>
            <div>
              <h4>Customer Portal</h4>
              <ul class="footer-links">
                <li><a href="${base}customer/account.html">My Account</a></li>
                <li><a href="${base}customer/orders.html">Track Orders</a></li>
                <li><a href="${base}customer/addresses.html">Saved Addresses</a></li>
                <li><a href="${base}customer/cart.html">Shopping Cart</a></li>
                <li><a href="${base}about.html">About SunGET</a></li>
                <li><a href="${base}contact.html">Request Installation Quote</a></li>
              </ul>
            </div>
            <div>
              <h4>Contact Us</h4>
              <ul class="footer-links">
                <li>Plot 42, Solar Tech Park, Sector 18, Gurugram</li>
                <li>Phone: +91 98765 43210</li>
                <li>Email: support@sungetsolar.com</li>
                <li>Mon–Sat: 9:00 AM – 7:00 PM IST</li>
              </ul>
            </div>
          </div>
          <div class="footer-bottom">
            <span>&copy; ${new Date().getFullYear()} SunGET Solar Energy Pvt. Ltd. All rights reserved.</span>
            <span>Secure Payments via Razorpay (UPI / Cards / Net Banking) &amp; Cash on Delivery</span>
          </div>
        </div>
      </footer>
    `;
  }
}

// Read-only fallback seed preview when Supabase isn't configured yet
export const FALLBACK_CATEGORIES = [
  { id: 'c1', name: 'Solar Panels', slug: 'solar-panels', description: 'High-efficiency Mono PERC & Bifacial photovoltaic modules.', icon: 'panel' },
  { id: 'c2', name: 'Solar Inverters', slug: 'solar-inverters', description: 'Smart hybrid, on-grid, and off-grid MPPT solar inverters.', icon: 'inverter' },
  { id: 'c3', name: 'Solar Batteries', slug: 'solar-batteries', description: 'Deep-cycle LiFePO4 lithium and tubular solar batteries.', icon: 'battery' },
  { id: 'c4', name: 'Solar Water Heaters', slug: 'solar-water-heaters', description: 'ETC and pressurized solar water heating systems.', icon: 'heater' },
  { id: 'c5', name: 'Solar Street Lights', slug: 'solar-street-lights', description: 'All-in-one dusk-to-dawn LED solar street lights.', icon: 'light' },
  { id: 'c6', name: 'Solar Accessories', slug: 'solar-accessories', description: 'MPPT charge controllers, DC cables, MC4 connectors & DCDB.', icon: 'accessory' },
];

export const FALLBACK_PRODUCTS = [
  {
    id: 'p1',
    category_id: 'c1',
    category: FALLBACK_CATEGORIES[0],
    name: 'SunGET 550W Mono PERC Half-Cut Solar Panel',
    slug: 'sunget-550w-mono-perc-panel',
    sku: 'SGT-PNL-550M',
    description: 'Tier-1 144-cell Mono PERC Half-Cut solar module engineered for maximum energy yield even in low-light and high-temperature climates. Includes 25-year linear performance warranty.',
    specifications: { 'Power Output': '550 Wp', 'Cell Type': 'Mono PERC Half-Cut', 'Module Efficiency': '21.3%', 'Warranty': '25 Years Performance' },
    price: 16500,
    discount_percent: 10,
    stock_quantity: 48,
    image_url: 'assets/images/products/panel-mono-550.svg',
    is_featured: true,
    is_bestseller: true,
    is_active: true,
  },
  {
    id: 'p2',
    category_id: 'c1',
    category: FALLBACK_CATEGORIES[0],
    name: 'SunGET 440W Bifacial Glass-to-Glass Panel',
    slug: 'sunget-440w-bifacial-panel',
    sku: 'SGT-PNL-440B',
    description: 'Dual-glass N-Type TOPCon bifacial solar panel harvesting up to 25% additional rear-side albedo sunlight.',
    specifications: { 'Power Output': '440 Wp', 'Cell Type': 'N-Type TOPCon Bifacial', 'Efficiency': '22.1%', 'Warranty': '30 Years Performance' },
    price: 14800,
    discount_percent: 8,
    stock_quantity: 32,
    image_url: 'assets/images/products/panel-bifacial-440.svg',
    is_featured: true,
    is_bestseller: false,
    is_active: true,
  },
  {
    id: 'p3',
    category_id: 'c2',
    category: FALLBACK_CATEGORIES[1],
    name: 'SunGET Pro 5kW Hybrid MPPT Solar Inverter',
    slug: 'sunget-pro-5kw-hybrid-inverter',
    sku: 'SGT-INV-5000H',
    description: 'Pure sine wave 5kW hybrid inverter with dual MPPT trackers, <10ms UPS switchover, Wi-Fi monitoring app, and lithium battery BMS support.',
    specifications: { 'Rated Power': '5000 W', 'System Voltage': '48 V DC', 'Efficiency': '97.6%', 'Warranty': '5 Years Onsite' },
    price: 54999,
    discount_percent: 12,
    stock_quantity: 18,
    image_url: 'assets/images/products/inverter-hybrid-5kw.svg',
    is_featured: true,
    is_bestseller: true,
    is_active: true,
  },
  {
    id: 'p4',
    category_id: 'c2',
    category: FALLBACK_CATEGORIES[1],
    name: 'SunGET GridTie 3kW Single-Phase On-Grid Inverter',
    slug: 'sunget-gridtie-3kw-inverter',
    sku: 'SGT-INV-3000G',
    description: 'Compact IP65 weatherproof string inverter built for residential net-metering rooftops.',
    specifications: { 'Rated Power': '3000 W', 'Max Efficiency': '98.1%', 'Protection': 'IP65 Outdoor', 'Warranty': '7 Years' },
    price: 31500,
    discount_percent: 5,
    stock_quantity: 25,
    image_url: 'assets/images/products/inverter-ongrid-3kw.svg',
    is_featured: false,
    is_bestseller: true,
    is_active: true,
  },
  {
    id: 'p5',
    category_id: 'c3',
    category: FALLBACK_CATEGORIES[2],
    name: 'SunGET Vault 5.12kWh LiFePO4 Lithium Solar Battery',
    slug: 'sunget-vault-5kwh-lifepo4-battery',
    sku: 'SGT-BAT-5120L',
    description: 'Wall-mountable 48V 100Ah Lithium Iron Phosphate storage unit with 6000+ cycle life and smart BMS.',
    specifications: { 'Energy': '5.12 kWh (51.2V 100Ah)', 'Chemistry': 'LiFePO4 Grade-A', 'Cycle Life': '6000+ Cycles', 'Warranty': '10 Years' },
    price: 89500,
    discount_percent: 10,
    stock_quantity: 14,
    image_url: 'assets/images/products/battery-lifepo4-5kwh.svg',
    is_featured: true,
    is_bestseller: true,
    is_active: true,
  },
  {
    id: 'p6',
    category_id: 'c3',
    category: FALLBACK_CATEGORIES[2],
    name: 'SunGET PowerMax 150Ah C10 Tubular Solar Battery',
    slug: 'sunget-powermax-150ah-tubular-battery',
    sku: 'SGT-BAT-150T',
    description: 'Heavy-duty 12V 150Ah C10-rated tall tubular lead-acid solar battery for reliable backup.',
    specifications: { 'Capacity': '150 Ah @ C10', 'Voltage': '12 V DC', 'Warranty': '60 Months' },
    price: 16200,
    discount_percent: 6,
    stock_quantity: 40,
    image_url: 'assets/images/products/battery-tubular-150ah.svg',
    is_featured: false,
    is_bestseller: false,
    is_active: true,
  },
  {
    id: 'p7',
    category_id: 'c4',
    category: FALLBACK_CATEGORIES[3],
    name: 'SunGET ThermoFlow 200 LPD ETC Solar Water Heater',
    slug: 'sunget-thermoflow-200-lpd-water-heater',
    sku: 'SGT-WTR-200ETC',
    description: '200 Litres Per Day evacuated glass tube solar water heater with SS-304 inner tank and 50mm PUF insulation.',
    specifications: { 'Capacity': '200 LPD', 'Inner Tank': 'SS 304 Steel', 'Warranty': '5 Years' },
    price: 24500,
    discount_percent: 8,
    stock_quantity: 16,
    image_url: 'assets/images/products/water-heater-200lpd.svg',
    is_featured: true,
    is_bestseller: false,
    is_active: true,
  },
  {
    id: 'p8',
    category_id: 'c4',
    category: FALLBACK_CATEGORIES[3],
    name: 'SunGET Pressurized 300 LPD Copper-Coil Solar Heater',
    slug: 'sunget-pressurized-300-lpd-heater',
    sku: 'SGT-WTR-300PRS',
    description: 'High-pressure 300 LPD solar water heating system designed for pressure pumps and multi-story homes.',
    specifications: { 'Capacity': '300 LPD', 'Working Pressure': '4 Bar', 'Warranty': '7 Years' },
    price: 42000,
    discount_percent: 10,
    stock_quantity: 9,
    image_url: 'assets/images/products/water-heater-300lpd.svg',
    is_featured: false,
    is_bestseller: false,
    is_active: true,
  },
  {
    id: 'p9',
    category_id: 'c5',
    category: FALLBACK_CATEGORIES[4],
    name: 'SunGET LumiPro 60W All-in-One Solar Street Light',
    slug: 'sunget-lumipro-60w-street-light',
    sku: 'SGT-LGT-60W',
    description: 'Integrated 60W LED street light with built-in monocrystalline solar panel, LiFePO4 battery, and PIR motion sensor.',
    specifications: { 'LED Output': '60 W (7800 lm)', 'Battery': '12.8V 30Ah LiFePO4', 'Protection': 'IP66' },
    price: 6800,
    discount_percent: 15,
    stock_quantity: 65,
    image_url: 'assets/images/products/street-light-60w.svg',
    is_featured: true,
    is_bestseller: true,
    is_active: true,
  },
  {
    id: 'p10',
    category_id: 'c5',
    category: FALLBACK_CATEGORIES[4],
    name: 'SunGET GardenGlow 24W Solar Bollard & Pathway Light',
    slug: 'sunget-gardenglow-24w-pathway-light',
    sku: 'SGT-LGT-24W',
    description: 'Architectural warm-white solar pathway and perimeter light for villas and campuses.',
    specifications: { 'LED Output': '24 W', 'Protection': 'IP65', 'Charging': '5-6 Hours' },
    price: 3200,
    discount_percent: 10,
    stock_quantity: 80,
    image_url: 'assets/images/products/street-light-24w.svg',
    is_featured: false,
    is_bestseller: false,
    is_active: true,
  },
  {
    id: 'p11',
    category_id: 'c6',
    category: FALLBACK_CATEGORIES[5],
    name: 'SunGET SmartMPPT 60A 12V/24V/48V Charge Controller',
    slug: 'sunget-smartmppt-60a-charge-controller',
    sku: 'SGT-ACC-MPPT60',
    description: '99.5% tracking efficiency 60A MPPT solar charge controller supporting lithium and lead-acid batteries.',
    specifications: { 'Max Charge': '60 A', 'System Voltage': '12V/24V/36V/48V Auto', 'Max PV Voc': '150V DC' },
    price: 8900,
    discount_percent: 12,
    stock_quantity: 42,
    image_url: 'assets/images/products/accessory-mppt-60a.svg',
    is_featured: true,
    is_bestseller: true,
    is_active: true,
  },
  {
    id: 'p12',
    category_id: 'c6',
    category: FALLBACK_CATEGORIES[5],
    name: 'SunGET Complete DC Protection Kit (4mm Cable + MC4 + DCDB)',
    slug: 'sunget-dc-protection-kit',
    sku: 'SGT-ACC-DCKIT',
    description: 'Pre-wired 1000V DCDB with Type-2 SPD, 16A DC MCB, 20m TUV 4sqmm solar cable, and 4 pairs of MC4 connectors.',
    specifications: { 'Max DC Voltage': '1000 V DC', 'Cable': '20m (10m Red + 10m Black)', 'Enclosure': 'IP65' },
    price: 4450,
    discount_percent: 5,
    stock_quantity: 55,
    image_url: 'assets/images/products/accessory-dc-kit.svg',
    is_featured: false,
    is_bestseller: false,
    is_active: true,
  },
];
