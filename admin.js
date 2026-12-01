(() => {
  'use strict';

  const formatNaira = (amt) => `₦${Number(amt || 0).toLocaleString('en-NG')}`;

  let orders = [];
  let catalog = [];
  let currentOrderFilter = 'all';

  // ==========================================================================
  // API CLIENT (REAL SQLITE BACKEND)
  // ==========================================================================
  async function apiGet(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`GET ${url} failed (${res.status})`);
    return res.json();
  }

  async function apiPost(url, data) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(`POST ${url} failed (${res.status})`);
    return res.json();
  }

  async function apiPatch(url, data) {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(`PATCH ${url} failed (${res.status})`);
    return res.json();
  }

  async function apiDelete(url) {
    const res = await fetch(url, { method: 'DELETE' });
    if (!res.ok) throw new Error(`DELETE ${url} failed (${res.status})`);
    return res.json();
  }

  async function refreshAllData() {
    const [fetchedOrders, fetchedProducts] = await Promise.all([
      apiGet('/api/orders'),
      apiGet('/api/products')
    ]);
    orders = fetchedOrders;
    catalog = fetchedProducts;
    renderOrders();
    renderInventory();
  }

  // ==========================================================================
  // SIDEBAR, NAVIGATION & LOGOUT MODAL
  // ==========================================================================
  const sidebar = document.getElementById('admin-sidebar');
  const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
  const btnMobileSidebar = document.getElementById('btn-mobile-sidebar');
  const headerPageTitle = document.getElementById('header-page-title');
  const sideLinks = document.querySelectorAll('.side-link[data-tab]');
  const tabPanels = document.querySelectorAll('.tab-panel');

  const TAB_TITLES = {
    dashboard: 'Dashboard Overview',
    orders: 'Babcock Orders & Receipts',
    inventory: 'Outfit Stock & Price Tagging',
    uploader: 'Upload New Outfit (Blog Style)'
  };

  if (localStorage.getItem('mario_sidebar_collapsed') === 'true') {
    sidebar?.classList.add('is-collapsed');
  }

  btnToggleSidebar?.addEventListener('click', () => {
    const collapsed = sidebar?.classList.toggle('is-collapsed');
    localStorage.setItem('mario_sidebar_collapsed', String(Boolean(collapsed)));
  });

  btnMobileSidebar?.addEventListener('click', () => {
    sidebar?.classList.toggle('is-mobile-open');
  });

  function switchTab(tabName) {
    sideLinks.forEach(b => b.classList.toggle('is-active', b.dataset.tab === tabName));
    tabPanels.forEach(p => p.classList.toggle('is-active', p.id === `panel-${tabName}`));
    if (headerPageTitle) headerPageTitle.textContent = TAB_TITLES[tabName] || 'Admin';
    sidebar?.classList.remove('is-mobile-open');
  }

  sideLinks.forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('sidebar-brand-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    switchTab('dashboard');
  });

  document.getElementById('btn-go-upload')?.addEventListener('click', () => switchTab('uploader'));
  document.getElementById('qa-upload')?.addEventListener('click', () => switchTab('uploader'));
  document.getElementById('qa-stock')?.addEventListener('click', () => switchTab('inventory'));
  document.getElementById('dash-view-all-orders')?.addEventListener('click', () => switchTab('orders'));

  const logoutModal = document.getElementById('logout-modal');
  document.getElementById('btn-open-logout')?.addEventListener('click', () => logoutModal?.classList.add('is-open'));
  document.getElementById('btn-close-logout')?.addEventListener('click', () => logoutModal?.classList.remove('is-open'));
  document.getElementById('btn-cancel-logout')?.addEventListener('click', () => logoutModal?.classList.remove('is-open'));

  // ==========================================================================
  // DASHBOARD & INCOMING BABCOCK ORDERS
  // ==========================================================================
  function renderOrders() {
    const awaiting = orders.filter(o => o.status === 'Awaiting Bank Confirmation').length;
    const dispatched = orders.filter(o => o.status === 'Approved / Dispatched').length;
    const totalRev = orders.reduce((s, o) => s + Number(o.total || 0), 0);

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl('dash-awaiting', awaiting);
    setEl('dash-dispatched', dispatched);
    setEl('dash-revenue', formatNaira(totalRev));
    setEl('badge-pending-orders', awaiting);

    const dashList = document.getElementById('dash-recent-orders-list');
    if (dashList) {
      dashList.innerHTML = orders.slice(0, 4).map(o => `
        <div class="dash-mini-row">
          <div>
            <strong style="font-size:0.82rem; color:#111827; display:block;">${o.customerName} • ${o.hall}</strong>
            <span style="font-size:0.72rem; color:#6b7280;">${o.outfit} (${o.rentDate})</span>
          </div>
          <strong style="font-size:0.84rem; color:#2c0813;">${formatNaira(o.total)}</strong>
        </div>
      `).join('');
    }

    const feed = document.getElementById('orders-feed-container');
    if (!feed) return;

    const filtered = currentOrderFilter === 'all'
      ? orders
      : orders.filter(o => o.status === currentOrderFilter);

    if (filtered.length === 0) {
      feed.innerHTML = `<div class="lb-card" style="grid-column:1/-1; text-align:center; color:#6b7280;">No orders in this status.</div>`;
      return;
    }

    feed.innerHTML = filtered.map(order => {
      const badgeClass = order.status === 'Awaiting Bank Confirmation'
        ? 'awaiting'
        : order.status === 'Approved / Dispatched' ? 'dispatched' : 'returned';

      const nextActionBtn = order.status === 'Awaiting Bank Confirmation'
        ? `<button type="button" class="btn-primary btn-advance" data-id="${order.id}" data-next="Approved / Dispatched">✓ Approve & Dispatch</button>`
        : order.status === 'Approved / Dispatched'
          ? `<button type="button" class="btn-outline btn-advance" data-id="${order.id}" data-next="Returned">↺ Mark Returned</button>`
          : `<span style="font-size:0.74rem; color:#166534; font-weight:600;">✓ Cycle Complete</span>`;

      const waText = encodeURIComponent(
        `Hello ${order.customerName}, Mario Collections here! Your Babcock rental (${order.outfit}) for ${order.rentDate} at ${order.hall} (Rm ${order.room}) is confirmed.`
      );

      return `
        <article class="order-card">
          <div class="order-top">
            <div>
              <span class="order-id">#${order.id}</span>
              <h3 class="order-customer">${order.customerName}</h3>
              <span style="font-size:0.74rem; color:#6b7280;">${order.email || ''} • ${order.phone}</span>
            </div>
            <span class="status-badge ${badgeClass}">${order.status}</span>
          </div>

          <div class="order-meta-grid">
            <div class="meta-item">
              <span>BABCOCK LOCATION</span>
              <strong>${order.hall}, Rm ${order.room}</strong>
            </div>
            <div class="meta-item">
              <span>TOTAL TRANSFERRED</span>
              <strong>${formatNaira(order.total)}</strong>
            </div>
            <div class="meta-item">
              <span>RENT ➔ RETURN</span>
              <strong>${order.rentDate} ➔ ${order.returnDate}</strong>
            </div>
            <div class="meta-item">
              <span>OUTFIT BOOKED</span>
              <strong>${order.outfit}</strong>
            </div>
          </div>

          <div class="order-actions">
            ${nextActionBtn}
            <button type="button" class="btn-outline btn-view-receipt" data-id="${order.id}">🧾 Receipt</button>
            <a href="https://wa.me/${(order.phone || '').replace(/[^0-9]/g, '')}?text=${waText}" target="_blank" class="btn-wa">💬 WhatsApp</a>
          </div>
        </article>
      `;
    }).join('');

    feed.querySelectorAll('.btn-advance').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        const next = e.currentTarget.dataset.next;
        const updated = await apiPatch(`/api/orders/${encodeURIComponent(id)}`, { status: next });
        const idx = orders.findIndex(o => o.id === id);
        if (idx >= 0) orders[idx] = updated;
        renderOrders();
      });
    });

    feed.querySelectorAll('.btn-view-receipt').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const order = orders.find(o => o.id === e.currentTarget.dataset.id);
        if (order) openReceiptModal(order);
      });
    });
  }

  document.querySelectorAll('#order-filters .f-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#order-filters .f-pill').forEach(p => p.classList.remove('is-active'));
      pill.classList.add('is-active');
      currentOrderFilter = pill.dataset.status;
      renderOrders();
    });
  });

  // Receipt Modal
  const receiptModal = document.getElementById('receipt-modal');
  function openReceiptModal(order) {
    document.getElementById('modal-order-title').textContent = `Transfer Receipt • #${order.id}`;
    const body = document.getElementById('modal-receipt-body');
    const imgHtml = order.receiptUrl
      ? `<img src="${order.receiptUrl}" style="width:100%; border:1px solid #e5e7eb; border-radius:6px; margin-bottom:0.85rem;" alt="Uploaded Transfer Receipt">`
      : `<div style="background:#f9fafb; border:1px dashed #d1d5db; padding:1.75rem; text-align:center; border-radius:8px; margin-bottom:0.85rem;">
           <strong style="display:block; color:#2c0813; font-size:1rem; margin-bottom:0.25rem;">Verified Bank Transfer Slip</strong>
           <span style="font-size:0.8rem; color:#6b7280;">${order.bankRef || 'Transfer Logged via Babcock Rental Form'}</span>
         </div>`;

    body.innerHTML = `
      ${imgHtml}
      <div style="font-size:0.84rem; color:#111827; line-height:1.6;">
        <strong>Student:</strong> ${order.customerName} (${order.phone})<br>
        <strong>Hall & Room:</strong> ${order.hall}, Room ${order.room}<br>
        <strong>Amount Transferred:</strong> ${formatNaira(order.total)}<br>
        <strong>Dates:</strong> ${order.rentDate} to ${order.returnDate}
      </div>
    `;
    receiptModal.classList.add('is-open');
  }

  document.getElementById('btn-close-modal')?.addEventListener('click', () => receiptModal.classList.remove('is-open'));

  // ==========================================================================
  // BLOG-STYLE OUTFIT UPLOADER (CONNECTED TO /api/upload & /api/products)
  // ==========================================================================
  const dropzone = document.getElementById('cover-dropzone');
  const imageInput = document.getElementById('comp-image-input');
  const imagePreview = document.getElementById('comp-image-preview');
  const dropPlaceholder = document.getElementById('dropzone-placeholder');
  const btnRemoveCover = document.getElementById('btn-remove-cover');
  let uploadedCoverUrl = '';

  dropzone?.addEventListener('click', (e) => {
    if (e.target === btnRemoveCover) return;
    imageInput?.click();
  });

  imageInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target.result;
      imagePreview.src = dataUrl;
      imagePreview.style.display = 'block';
      dropPlaceholder.style.display = 'none';
      btnRemoveCover.style.display = 'block';

      try {
        const res = await apiPost('/api/upload', { filename: file.name, dataUrl });
        uploadedCoverUrl = res.url;
      } catch (err) {
        uploadedCoverUrl = dataUrl;
      }
    };
    reader.readAsDataURL(file);
  });

  btnRemoveCover?.addEventListener('click', (e) => {
    e.stopPropagation();
    uploadedCoverUrl = '';
    imageInput.value = '';
    imagePreview.style.display = 'none';
    dropPlaceholder.style.display = 'block';
    btnRemoveCover.style.display = 'none';
  });

  // Smart Category Sizing Rules
  const compCategory = document.getElementById('comp-category');
  const sizeChipsBox = document.getElementById('comp-size-chips');
  const categoryRuleNote = document.getElementById('category-rule-note');

  const SIZE_PRESETS = {
    'Accessories': { chips: ['One Size'], note: 'Accessories automatically lock to One Size.' },
    'Fans': { chips: ['One Size'], note: 'Hand fans automatically lock to One Size.' },
    'Shoes': { chips: ['EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45'], note: 'Footwear displays European shoe sizing.' },
    'Gowns': { chips: ['UK 8', 'UK 10', 'UK 12', 'UK 14'], note: 'Gowns display UK dress sizing.' },
    'Female Traditional': { chips: ['UK 8', 'UK 10', 'UK 12', 'UK 14'], note: 'Female Traditional displays UK sizing.' },
    'default': { chips: ['48-50', '50-52', '52-54', 'XL'], note: 'Suits & Male Traditional display bespoke chest/waist sizing.' }
  };

  compCategory?.addEventListener('change', () => {
    const preset = SIZE_PRESETS[compCategory.value] || SIZE_PRESETS.default;
    sizeChipsBox.innerHTML = preset.chips.map((sz, i) =>
      `<label class="chip-check"><input type="checkbox" value="${sz}" ${i === 0 || sz === '50-52' ? 'checked' : ''}><span>${sz}</span></label>`
    ).join('');
    categoryRuleNote.textContent = preset.note;
  });

  const compInStock = document.getElementById('comp-in-stock');
  const compStockLabel = document.getElementById('comp-stock-label');
  compInStock?.addEventListener('change', () => {
    compStockLabel.textContent = compInStock.checked ? 'In Stock (Ready for Booking)' : 'Out of Stock (Hidden / Disabled)';
  });

  const compListingType = document.getElementById('comp-listing-type');
  function syncListingTypeFields() {
    const val = compListingType?.value || 'both';
    const gBuy = document.getElementById('group-buy-price');
    const gRent = document.getElementById('group-rent-price');
    const gDep = document.getElementById('group-deposit');
    if (gBuy) gBuy.style.display = val === 'rent_only' ? 'none' : 'block';
    if (gRent) gRent.style.display = val === 'buy_only' ? 'none' : 'block';
    if (gDep) gDep.style.display = val === 'buy_only' ? 'none' : 'block';
  }
  compListingType?.addEventListener('change', syncListingTypeFields);
  syncListingTypeFields();

  async function publishOutfit(isDraft) {
    const title = document.getElementById('comp-title').value.trim();
    const desc = document.getElementById('comp-desc').value.trim();
    if (!title) {
      alert('Please enter an outfit title first.');
      return;
    }

    const listingType = compListingType?.value || 'both';
    const checkedSizes = Array.from(sizeChipsBox.querySelectorAll('input:checked')).map(el => el.value);
    const payload = {
      title,
      category: compCategory.value,
      listingType,
      buyPrice: listingType === 'rent_only' ? 0 : parseInt(document.getElementById('comp-buy-price').value || '0', 10),
      rentPrice: listingType === 'buy_only' ? 0 : parseInt(document.getElementById('comp-rent-price').value || '0', 10),
      deposit: listingType === 'buy_only' ? 0 : parseInt(document.getElementById('comp-deposit').value || '0', 10),
      qty: parseInt(document.getElementById('comp-qty').value || '1', 10),
      inStock: isDraft ? false : compInStock.checked,
      sizes: checkedSizes.length ? checkedSizes : ['50-52'],
      image: uploadedCoverUrl || 'assets/red-suit-shop.jpg',
      desc: desc || 'Bespoke piece available for Babcock campus rental or outright purchase.'
    };

    const created = await apiPost('/api/products', payload);
    catalog.unshift(created);
    renderInventory();

    document.getElementById('outfit-composer-form').reset();
    syncListingTypeFields();
    btnRemoveCover?.click();
    switchTab('inventory');
  }

  document.getElementById('btn-publish-outfit')?.addEventListener('click', () => publishOutfit(false));
  document.getElementById('btn-save-draft')?.addEventListener('click', () => publishOutfit(true));

  // ==========================================================================
  // INVENTORY & STOCK MANAGER (CONNECTED TO /api/products/:id)
  // ==========================================================================
  const invSearch = document.getElementById('inv-search');
  const priceModal = document.getElementById('price-modal');

  function renderInventory() {
    const tbody = document.getElementById('inventory-table-body');
    const query = (invSearch?.value || '').toLowerCase();
    document.getElementById('badge-total-stock').textContent = catalog.length;

    const dashCount = document.getElementById('dash-catalog-count');
    const dashInStock = document.getElementById('dash-instock-pill');
    if (dashCount) dashCount.textContent = catalog.length;
    if (dashInStock) {
      const inCount = catalog.filter(i => i.inStock).length;
      dashInStock.textContent = `${inCount} In Stock`;
    }

    const filtered = catalog.filter(item =>
      item.title.toLowerCase().includes(query) || item.category.toLowerCase().includes(query)
    );

    tbody.innerHTML = filtered.map(item => `
      <tr>
        <td>
          <div class="inv-item-cell">
            <img src="${item.image}" class="inv-thumb" alt="${item.title}">
            <div>
              <strong style="color:#111827; display:block;">${item.title}</strong>
              <span style="font-size:0.72rem; color:#6b7280;">Sizes: ${(item.sizes || []).join(', ')}</span>
            </div>
          </div>
        </td>
        <td>${item.category}</td>
        <td><strong>${formatNaira(item.buyPrice)}</strong></td>
        <td><strong>${formatNaira(item.rentPrice)}</strong></td>
        <td>${formatNaira(item.deposit)}</td>
        <td>
          <div style="display:inline-flex; align-items:center; gap:0.4rem;">
            <button type="button" class="btn-outline btn-qty" data-id="${item.id}" data-delta="-1" style="padding:0.15rem 0.45rem;">-</button>
            <strong>${item.qty}</strong>
            <button type="button" class="btn-outline btn-qty" data-id="${item.id}" data-delta="1" style="padding:0.15rem 0.45rem;">+</button>
          </div>
        </td>
        <td>
          <button type="button" class="stock-pill-btn ${item.inStock ? 'in-stock' : 'out-stock'} btn-toggle-stock" data-id="${item.id}">
            ${item.inStock ? '● In Stock' : '○ Out of Stock'}
          </button>
        </td>
        <td>
          <div style="display:flex; gap:0.4rem;">
            <button type="button" class="btn-outline btn-edit-price" data-id="${item.id}" style="padding:0.3rem 0.6rem; font-size:0.72rem;">Edit Price</button>
            <button type="button" class="btn-outline btn-delete-item" data-id="${item.id}" style="padding:0.3rem 0.55rem; font-size:0.72rem; color:#dc2626;">✕</button>
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-toggle-stock').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        const item = catalog.find(i => i.id === id);
        if (!item) return;
        const updated = await apiPatch(`/api/products/${encodeURIComponent(id)}`, { inStock: !item.inStock });
        Object.assign(item, updated);
        renderInventory();
      });
    });

    tbody.querySelectorAll('.btn-qty').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        const delta = parseInt(e.currentTarget.dataset.delta, 10);
        const item = catalog.find(i => i.id === id);
        if (!item) return;
        const nextQty = Math.max(0, item.qty + delta);
        const updated = await apiPatch(`/api/products/${encodeURIComponent(id)}`, { qty: nextQty, inStock: nextQty > 0 });
        Object.assign(item, updated);
        renderInventory();
      });
    });

    tbody.querySelectorAll('.btn-edit-price').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const item = catalog.find(i => i.id === e.currentTarget.dataset.id);
        if (!item) return;
        document.getElementById('edit-item-id').value = item.id;
        document.getElementById('price-modal-title').textContent = `Edit Price • ${item.title}`;
        document.getElementById('edit-buy').value = item.buyPrice;
        document.getElementById('edit-rent').value = item.rentPrice;
        document.getElementById('edit-deposit').value = item.deposit;
        priceModal.classList.add('is-open');
      });
    });

    tbody.querySelectorAll('.btn-delete-item').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        await apiDelete(`/api/products/${encodeURIComponent(id)}`);
        catalog = catalog.filter(i => i.id !== id);
        renderInventory();
      });
    });
  }

  invSearch?.addEventListener('input', renderInventory);
  document.getElementById('btn-close-price-modal')?.addEventListener('click', () => priceModal.classList.remove('is-open'));

  document.getElementById('quick-price-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-item-id').value;
    const updated = await apiPatch(`/api/products/${encodeURIComponent(id)}`, {
      buyPrice: parseInt(document.getElementById('edit-buy').value, 10),
      rentPrice: parseInt(document.getElementById('edit-rent').value, 10),
      deposit: parseInt(document.getElementById('edit-deposit').value, 10)
    });
    const item = catalog.find(i => i.id === id);
    if (item) Object.assign(item, updated);
    renderInventory();
    priceModal.classList.remove('is-open');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      receiptModal?.classList.remove('is-open');
      priceModal?.classList.remove('is-open');
      logoutModal?.classList.remove('is-open');
    }
  });

  // Boot: Fetch Live Data from SQLite API
  refreshAllData().catch(err => console.error('Admin API load error:', err));
})();
