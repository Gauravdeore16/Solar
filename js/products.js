// ============================================================================
// SunGET Solar — Products, Categories, Search, Filters & Wishlist
// ============================================================================

import { getCurrentUser } from './auth.js';
import { addToCart } from './cart.js';
import {
  discountedPrice,
  escapeHtml,
  FALLBACK_CATEGORIES,
  FALLBACK_PRODUCTS,
  formatINR,
  getBasePath,
  getSupabase,
  resolveAssetUrl,
  showToast,
} from './supabase.js';

export async function fetchCategories() {
  const supabase = getSupabase();
  if (!supabase) return FALLBACK_CATEGORIES;

  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error || !data?.length) return FALLBACK_CATEGORIES;
  return data;
}

export async function fetchProducts({ categorySlug = '', search = '', sort = 'featured', inStockOnly = false } = {}) {
  const supabase = getSupabase();

  if (!supabase) {
    let items = [...FALLBACK_PRODUCTS];
    if (categorySlug) {
      items = items.filter((p) => p.category?.slug === categorySlug);
    }
    if (search) {
      const q = search.toLowerCase();
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q),
      );
    }
    if (inStockOnly) {
      items = items.filter((p) => p.stock_quantity > 0);
    }
    if (sort === 'price_asc') items.sort((a, b) => discountedPrice(a.price, a.discount_percent) - discountedPrice(b.price, b.discount_percent));
    if (sort === 'price_desc') items.sort((a, b) => discountedPrice(b.price, b.discount_percent) - discountedPrice(a.price, a.discount_percent));
    if (sort === 'bestseller') items.sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller));
    return items;
  }

  let query = supabase
    .from('products')
    .select('*, category:categories(id, name, slug)')
    .eq('is_active', true);

  if (inStockOnly) {
    query = query.gt('stock_quantity', 0);
  }

  const { data, error } = await query;
  if (error) {
    console.error('Product load error:', error);
    return [];
  }

  let items = (data || []).map((p) => ({
    ...p,
    category: Array.isArray(p.category) ? p.category[0] : p.category,
  }));

  if (categorySlug) {
    items = items.filter((p) => p.category?.slug === categorySlug);
  }
  if (search) {
    const q = search.toLowerCase();
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q),
    );
  }

  if (sort === 'price_asc') {
    items.sort((a, b) => discountedPrice(a.price, a.discount_percent) - discountedPrice(b.price, b.discount_percent));
  } else if (sort === 'price_desc') {
    items.sort((a, b) => discountedPrice(b.price, b.discount_percent) - discountedPrice(a.price, a.discount_percent));
  } else if (sort === 'bestseller') {
    items.sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller));
  } else {
    items.sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
  }

  return items;
}

export async function getWishlistSet() {
  const supabase = getSupabase();
  const user = await getCurrentUser();
  if (!supabase || !user) return new Set();

  const { data } = await supabase
    .from('wishlists')
    .select('product_id')
    .eq('user_id', user.id);

  return new Set((data || []).map((w) => w.product_id));
}

export async function toggleWishlist(productId, btnEl) {
  const supabase = getSupabase();
  const user = await getCurrentUser();
  if (!supabase || !user) {
    showToast('Please login to save products to your wishlist.', 'info');
    return;
  }

  const isSaved = btnEl?.classList.contains('active');
  if (isSaved) {
    await supabase.from('wishlists').delete().eq('user_id', user.id).eq('product_id', productId);
    btnEl.classList.remove('active');
    btnEl.innerHTML = '♡';
    showToast('Removed from wishlist', 'info');
  } else {
    await supabase.from('wishlists').insert({ user_id: user.id, product_id: productId });
    btnEl.classList.add('active');
    btnEl.innerHTML = '♥';
    showToast('Saved to your wishlist', 'success');
  }
}

export function renderProductCard(product, wishlistSet = new Set()) {
  const base = getBasePath();
  const finalPrice = discountedPrice(product.price, product.discount_percent);
  const inWishlist = wishlistSet.has(product.id);
  const detailUrl = `${base}product-details.html?slug=${encodeURIComponent(product.slug)}`;

  let stockHtml = '<span class="stock-text stock-in">In Stock</span>';
  if (product.stock_quantity <= 0) {
    stockHtml = '<span class="stock-text stock-out">Out of Stock</span>';
  } else if (product.stock_quantity <= 5) {
    stockHtml = `<span class="stock-text stock-low">Only ${product.stock_quantity} left</span>`;
  }

  return `
    <article class="product-card">
      <div class="product-thumb">
        <a href="${detailUrl}">
          <img src="${resolveAssetUrl(product.image_url)}" alt="${escapeHtml(product.name)}" loading="lazy" />
        </a>
        <div class="product-badges">
          ${product.discount_percent > 0 ? `<span class="badge badge-amber">${Number(product.discount_percent)}% OFF</span>` : ''}
          ${product.is_bestseller ? '<span class="badge badge-green">Bestseller</span>' : ''}
        </div>
        <button type="button" class="wishlist-icon-btn ${inWishlist ? 'active' : ''}" data-wishlist-id="${product.id}" title="Save to Wishlist">
          ${inWishlist ? '♥' : '♡'}
        </button>
      </div>
      <div class="product-body">
        <span class="product-cat-label">${escapeHtml(product.category?.name || 'Solar')}</span>
        <h3 class="product-title">
          <a href="${detailUrl}">${escapeHtml(product.name)}</a>
        </h3>
        <div class="product-sku">SKU: ${escapeHtml(product.sku)} &bull; ${stockHtml}</div>
        <div class="product-price-row">
          <span class="price-current">${formatINR(finalPrice)}</span>
          ${product.discount_percent > 0 ? `<span class="price-original">${formatINR(product.price)}</span>` : ''}
        </div>
        <div class="product-actions">
          <button type="button" class="btn btn-primary btn-sm" data-add-cart="${product.id}" ${product.stock_quantity <= 0 ? 'disabled' : ''}>
            ${product.stock_quantity <= 0 ? 'Out of Stock' : 'Add to Cart'}
          </button>
          <a href="${detailUrl}" class="btn btn-outline btn-sm">Details</a>
        </div>
      </div>
    </article>
  `;
}

export function bindProductCardEvents(container) {
  if (!container) return;
  container.querySelectorAll('[data-add-cart]').forEach((btn) => {
    btn.addEventListener('click', () => addToCart(btn.dataset.addCart, 1));
  });
  container.querySelectorAll('[data-wishlist-id]').forEach((btn) => {
    btn.addEventListener('click', () => toggleWishlist(btn.dataset.wishlistId, btn));
  });
}

const CATEGORY_EMOJI = {
  panel: '☀️',
  inverter: '⚡',
  battery: '🔋',
  heater: '🌡️',
  light: '💡',
  accessory: '🔌',
};

export async function renderHomeSections() {
  const catGrid = document.getElementById('home-categories-grid');
  const featuredGrid = document.getElementById('home-featured-grid');
  const bestGrid = document.getElementById('home-bestsellers-grid');
  const base = getBasePath();

  const [categories, products, wishlistSet] = await Promise.all([
    fetchCategories(),
    fetchProducts(),
    getWishlistSet(),
  ]);

  if (catGrid) {
    catGrid.innerHTML = categories
      .map(
        (c) => `
        <a href="${base}products.html?category=${encodeURIComponent(c.slug)}" class="category-card">
          <div class="category-icon">${CATEGORY_EMOJI[c.icon] || '☀️'}</div>
          <h3>${escapeHtml(c.name)}</h3>
          <span>Explore range</span>
        </a>
      `,
      )
      .join('');
  }

  if (featuredGrid) {
    const featured = products.filter((p) => p.is_featured).slice(0, 4);
    featuredGrid.innerHTML = featured.map((p) => renderProductCard(p, wishlistSet)).join('');
    bindProductCardEvents(featuredGrid);
  }

  if (bestGrid) {
    const bestsellers = products.filter((p) => p.is_bestseller).slice(0, 4);
    bestGrid.innerHTML = bestsellers.map((p) => renderProductCard(p, wishlistSet)).join('');
    bindProductCardEvents(bestGrid);
  }
}

export async function initCatalogPage() {
  const catListEl = document.getElementById('catalog-category-list');
  const gridEl = document.getElementById('catalog-products-grid');
  const countEl = document.getElementById('catalog-result-count');
  const searchInput = document.getElementById('catalog-search');
  const sortSelect = document.getElementById('catalog-sort');
  const stockCheckbox = document.getElementById('catalog-instock-only');

  const params = new URLSearchParams(window.location.search);
  let activeCategory = params.get('category') || '';
  let searchQuery = params.get('q') || '';
  if (searchInput && searchQuery) searchInput.value = searchQuery;

  const categories = await fetchCategories();
  const wishlistSet = await getWishlistSet();

  function renderCategoryFilters() {
    if (!catListEl) return;
    catListEl.innerHTML = `
      <li>
        <button type="button" class="filter-btn ${activeCategory === '' ? 'active' : ''}" data-cat="">
          All Solar Products
        </button>
      </li>
      ${categories
        .map(
          (c) => `
          <li>
            <button type="button" class="filter-btn ${activeCategory === c.slug ? 'active' : ''}" data-cat="${escapeHtml(c.slug)}">
              <span>${escapeHtml(c.name)}</span>
            </button>
          </li>
        `,
        )
        .join('')}
    `;

    catListEl.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.dataset.cat || '';
        renderCategoryFilters();
        loadAndRenderProducts();
      });
    });
  }

  async function loadAndRenderProducts() {
    if (!gridEl) return;
    gridEl.innerHTML = '<div class="spinner" style="grid-column:1/-1;"></div>';

    const items = await fetchProducts({
      categorySlug: activeCategory,
      search: searchInput?.value.trim() || '',
      sort: sortSelect?.value || 'featured',
      inStockOnly: Boolean(stockCheckbox?.checked),
    });

    if (countEl) {
      countEl.textContent = `Showing ${items.length} product${items.length === 1 ? '' : 's'}`;
    }

    if (items.length === 0) {
      gridEl.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <h3>No solar products match your filters</h3>
          <p>Try clearing your search or switching categories.</p>
          <button type="button" id="reset-catalog-filters" class="btn btn-primary btn-sm">Reset Filters</button>
        </div>
      `;
      document.getElementById('reset-catalog-filters')?.addEventListener('click', () => {
        activeCategory = '';
        if (searchInput) searchInput.value = '';
        if (stockCheckbox) stockCheckbox.checked = false;
        renderCategoryFilters();
        loadAndRenderProducts();
      });
      return;
    }

    gridEl.innerHTML = items.map((p) => renderProductCard(p, wishlistSet)).join('');
    bindProductCardEvents(gridEl);
  }

  searchInput?.addEventListener('input', () => loadAndRenderProducts());
  sortSelect?.addEventListener('change', () => loadAndRenderProducts());
  stockCheckbox?.addEventListener('change', () => loadAndRenderProducts());

  renderCategoryFilters();
  await loadAndRenderProducts();
}

export async function initProductDetailsPage() {
  const container = document.getElementById('product-details-container');
  if (!container) return;

  const params = new URLSearchParams(window.location.search);
  const slug = params.get('slug');
  const id = params.get('id');

  const supabase = getSupabase();
  let product = null;

  if (supabase) {
    let query = supabase.from('products').select('*, category:categories(name, slug)').eq('is_active', true);
    if (slug) query = query.eq('slug', slug);
    else if (id) query = query.eq('id', id);
    const { data } = await query.maybeSingle();
    if (data) {
      product = { ...data, category: Array.isArray(data.category) ? data.category[0] : data.category };
    }
  } else {
    product = FALLBACK_PRODUCTS.find((p) => (slug ? p.slug === slug : p.id === id)) || FALLBACK_PRODUCTS[0];
  }

  if (!product) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Product Not Found</h3>
        <p>This solar product may have been discontinued or moved.</p>
        <a href="./products.html" class="btn btn-primary">Back to Catalogue</a>
      </div>
    `;
    return;
  }

  document.title = `${product.name} | SunGET Solar`;
  const finalPrice = discountedPrice(product.price, product.discount_percent);
  const wishlistSet = await getWishlistSet();
  const inWishlist = wishlistSet.has(product.id);
  const specs = product.specifications && typeof product.specifications === 'object' ? product.specifications : {};

  container.innerHTML = `
    <div class="product-detail-grid">
      <div class="detail-image-box">
        <img src="${resolveAssetUrl(product.image_url)}" alt="${escapeHtml(product.name)}" />
      </div>
      <div class="detail-meta">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="badge badge-blue">${escapeHtml(product.category?.name || 'Solar')}</span>
          ${product.discount_percent > 0 ? `<span class="badge badge-amber">Save ${Number(product.discount_percent)}%</span>` : ''}
          ${product.is_bestseller ? '<span class="badge badge-green">Bestseller</span>' : ''}
        </div>
        <h1>${escapeHtml(product.name)}</h1>
        <p style="color:var(--slate-500);margin:0;">SKU: <strong>${escapeHtml(product.sku)}</strong></p>

        <div class="detail-price-box">
          <span class="price-current">${formatINR(finalPrice)}</span>
          ${product.discount_percent > 0 ? `<span class="price-original">${formatINR(product.price)}</span>` : ''}
          <span style="margin-left:auto;">
            ${
              product.stock_quantity > 0
                ? `<span class="badge badge-green">In Stock (${product.stock_quantity} available)</span>`
                : '<span class="badge badge-red">Out of Stock</span>'
            }
          </span>
        </div>

        <p style="color:var(--slate-700);">${escapeHtml(product.description)}</p>

        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:20px 0;">
          <div class="qty-control">
            <button type="button" id="detail-qty-dec">-</button>
            <input type="number" id="detail-qty" value="1" min="1" max="${Math.max(1, product.stock_quantity)}" />
            <button type="button" id="detail-qty-inc">+</button>
          </div>
          <button type="button" id="detail-add-cart" class="btn btn-primary btn-lg" ${product.stock_quantity <= 0 ? 'disabled' : ''}>
            ${product.stock_quantity <= 0 ? 'Out of Stock' : 'Add to Cart'}
          </button>
          <button type="button" id="detail-wishlist-btn" class="btn btn-outline ${inWishlist ? 'active' : ''}">
            ${inWishlist ? '♥ Saved' : '♡ Wishlist'}
          </button>
        </div>

        <div class="alert alert-info" style="font-size:0.86rem;">
          Free shipping on orders ₹15,000+ &bull; GST Invoice included &bull; Cash on Delivery &amp; UPI/Cards supported
        </div>

        <h3 style="margin:24px 0 8px;">Technical Specifications</h3>
        <table class="specs-table">
          <tbody>
            ${Object.entries(specs)
              .map(
                ([k, v]) => `
                <tr>
                  <th>${escapeHtml(k)}</th>
                  <td>${escapeHtml(v)}</td>
                </tr>
              `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const qtyInput = document.getElementById('detail-qty');
  document.getElementById('detail-qty-dec')?.addEventListener('click', () => {
    qtyInput.value = String(Math.max(1, Number(qtyInput.value) - 1));
  });
  document.getElementById('detail-qty-inc')?.addEventListener('click', () => {
    qtyInput.value = String(Math.min(product.stock_quantity, Number(qtyInput.value) + 1));
  });
  document.getElementById('detail-add-cart')?.addEventListener('click', () => {
    addToCart(product.id, Number(qtyInput.value || 1));
  });
  document.getElementById('detail-wishlist-btn')?.addEventListener('click', (e) => {
    toggleWishlist(product.id, e.currentTarget);
  });
}
