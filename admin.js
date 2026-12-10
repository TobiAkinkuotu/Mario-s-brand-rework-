(() => {
  'use strict';

  const formatNaira = (amt) => `₦${Number(amt || 0).toLocaleString('en-NG')}`;

  let orders = [];
  let catalog = [];
  let currentOrderFilter = 'all';
  let currentRentalFilter = 'all';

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

  let waLogs = [];
  let waStatus = null;
  let allReviews = [];
  let storeSettings = {};

  async function refreshAllData() {
    const [fetchedOrders, fetchedProducts, fetchedWaStatus, fetchedWaLogs, fetchedReviews, fetchedSettings] = await Promise.all([
      apiGet('/api/orders'),
      apiGet('/api/products'),
      apiGet('/api/whatsapp/status'),
      apiGet('/api/whatsapp/logs'),
      apiGet('/api/reviews'),
      apiGet('/api/settings')
    ]);
    orders = fetchedOrders;
    catalog = fetchedProducts;
    waStatus = fetchedWaStatus;
    waLogs = fetchedWaLogs;
    allReviews = fetchedReviews;
    storeSettings = fetchedSettings;
    renderOrders();
    renderInventory();
    renderWhatsAppPanel();
    renderReviewsPanel();
    renderSettingsPanel();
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
    rentals: 'Rentals, Returns & Caution Fees',
    inventory: 'Outfit Stock & Price Tagging',
    uploader: 'Upload New Outfit (Blog Style)',
    whatsapp: 'Meta WhatsApp Cloud API',
    reviews: 'Student Reviews Moderation',
    settings: 'Store Settings'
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
  document.getElementById('qa-rentals')?.addEventListener('click', () => switchTab('rentals'));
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

    const orderQuery = (document.getElementById('orders-search')?.value || '').trim().toLowerCase();
    const filtered = orders.filter(o => {
      const statusOk = currentOrderFilter === 'all' || o.status === currentOrderFilter;
      const hay = `${o.id} ${o.customerName} ${o.matricNumber} ${o.hall} ${o.room} ${o.outfit} ${o.phone}`.toLowerCase();
      return statusOk && (!orderQuery || hay.includes(orderQuery));
    });

    if (filtered.length === 0) {
      feed.innerHTML = `<div class="lb-card" style="grid-column:1/-1; text-align:center; color:#6b7280;">No orders matching this filter.</div>`;
      renderRentals();
      return;
    }

    feed.innerHTML = filtered.map(order => {
      const badgeClass = order.status === 'Awaiting Bank Confirmation'
        ? 'awaiting'
        : order.status === 'Approved / Dispatched' ? 'dispatched' : 'returned';

      const nextActionBtn = order.status === 'Awaiting Bank Confirmation'
        ? `<button type="button" class="btn-primary btn-advance" data-id="${order.id}" data-next="Approved / Dispatched" data-sign="true">✓ Counter-Sign & Dispatch</button>`
        : order.status === 'Approved / Dispatched'
          ? `<button type="button" class="btn-outline btn-advance" data-id="${order.id}" data-next="Returned">↺ Mark Returned</button>`
          : `<span style="font-size:0.74rem; color:#166534; font-weight:600;">✓ Returned (${order.cautionStatus || 'Held'})</span>`;

      const waText = encodeURIComponent(
        `Hello ${order.customerName}, Mario Collections × Babcock Investment Group here! Your Official Receipt (#${order.id}) for ${order.outfit} (${order.rentDate} ➔ Return by ${order.returnDate}) at ${order.hall}, Rm ${order.room} is confirmed & counter-signed.`
      );

      const academicLine = [order.matricNumber, order.course, order.department].filter(Boolean).join(' • ');

      return `
        <article class="order-card">
          <div class="order-top">
            <div>
              <span class="order-id">#${order.id} ${order.managerSigned ? '• ✓ SIGNED' : ''} ${order.studentIdUrl ? '• 🪪 ID VERIFIED' : ''}</span>
              <h3 class="order-customer">${order.customerName}</h3>
              <span style="font-size:0.74rem; color:#6b7280; display:block;">${academicLine || (order.email || '')} • ${order.phone}</span>
            </div>
            <span class="status-badge ${badgeClass}">${order.status}</span>
          </div>

          <div class="order-meta-grid">
            <div class="meta-item">
              <span>BABCOCK LOCATION</span>
              <strong>${order.hall}, Rm ${order.room}</strong>
            </div>
            <div class="meta-item">
              <span>PAID / CAUTION FEE</span>
              <strong>${formatNaira(order.total)} ${order.cautionFeePaid ? `<small style="color:#6b7280;">(Caution: ${formatNaira(order.cautionFeePaid)})</small>` : ''}</strong>
            </div>
            <div class="meta-item">
              <span>USE ➔ EXPECTED RETURN</span>
              <strong>${order.rentDate} ➔ ${order.returnDate}</strong>
            </div>
            <div class="meta-item">
              <span>OUTFIT BOOKED</span>
              <strong>${order.outfit}</strong>
            </div>
          </div>

          <div class="order-actions">
            ${nextActionBtn}
            <button type="button" class="btn-outline btn-view-receipt" data-id="${order.id}">📄 Signed Contract</button>
            <a href="https://wa.me/${(order.phone || '').replace(/[^0-9]/g, '')}?text=${waText}" target="_blank" class="btn-wa">💬 WhatsApp</a>
          </div>
        </article>
      `;
    }).join('');

    feed.querySelectorAll('.btn-advance').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        const next = e.currentTarget.dataset.next;
        const shouldSign = e.currentTarget.dataset.sign === 'true';
        const body = shouldSign ? { status: next, managerSigned: true } : { status: next };
        const updated = await apiPatch(`/api/orders/${encodeURIComponent(id)}`, body);
        const idx = orders.findIndex(o => o.id === id);
        if (idx >= 0) orders[idx] = updated;
        renderOrders();
        refreshWhatsAppLogsQuietly();
      });
    });

    feed.querySelectorAll('.btn-view-receipt').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const order = orders.find(o => o.id === e.currentTarget.dataset.id);
        if (order) openReceiptModal(order);
      });
    });

    renderRentals();
  }

  async function refreshWhatsAppLogsQuietly() {
    try {
      waLogs = await apiGet('/api/whatsapp/logs');
      renderWhatsAppPanel();
    } catch (_) {}
  }

  function isRentalOverdue(order) {
    if (order.status === 'Returned' || !order.returnDate) return false;
    const due = new Date(`${order.returnDate}T23:59:59`);
    if (Number.isNaN(due.getTime())) return false;
    return due < new Date();
  }

  function renderRentals() {
    const rentals = orders.filter(o => (o.mode || 'rent') !== 'buy');
    const activeOut = rentals.filter(o => o.status === 'Approved / Dispatched');
    const pendingPickup = rentals.filter(o => o.status === 'Awaiting Bank Confirmation');
    const overdue = rentals.filter(isRentalOverdue);

    const cautionHeld = rentals
      .filter(o => (o.cautionStatus || 'Held') === 'Held')
      .reduce((sum, o) => sum + Number(o.cautionFeePaid || 0), 0);
    const cautionRefunded = rentals
      .filter(o => o.cautionStatus === 'Refunded')
      .reduce((sum, o) => sum + Number(o.cautionFeePaid || 0), 0);

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl('rental-active-count', activeOut.length);
    setEl('rental-overdue-count', overdue.length);
    setEl('rental-caution-held', formatNaira(cautionHeld));
    setEl('rental-caution-refunded', formatNaira(cautionRefunded));
    setEl('badge-active-rentals', activeOut.length + pendingPickup.length);

    const feed = document.getElementById('rentals-feed-container');
    if (!feed) return;

    let filtered = rentals;
    if (currentRentalFilter === 'active') filtered = activeOut;
    else if (currentRentalFilter === 'pending') filtered = pendingPickup;
    else if (currentRentalFilter === 'overdue') filtered = overdue;
    else if (currentRentalFilter === 'returned') filtered = rentals.filter(o => o.status === 'Returned');

    const rentalQuery = (document.getElementById('rentals-search')?.value || '').trim().toLowerCase();
    if (rentalQuery) {
      filtered = filtered.filter(o => `${o.id} ${o.customerName} ${o.matricNumber} ${o.hall} ${o.outfit} ${o.phone}`.toLowerCase().includes(rentalQuery));
    }

    if (filtered.length === 0) {
      feed.innerHTML = `<div class="lb-card" style="grid-column:1/-1; text-align:center; color:#6b7280;">No rentals in this category right now.</div>`;
      return;
    }

    feed.innerHTML = filtered.map(order => {
      const over = isRentalOverdue(order);
      const statusBadge = over
        ? `<span class="status-badge" style="background:#fef2f2; color:#991b1b; border:1px solid #fecaca;">⚠️ Overdue Return</span>`
        : order.status === 'Returned'
          ? `<span class="status-badge returned">✓ Returned • ${order.cautionStatus || 'Held'}</span>`
          : order.status === 'Approved / Dispatched'
            ? `<span class="status-badge dispatched">Out on Rent</span>`
            : `<span class="status-badge awaiting">Pending Pickup</span>`;

      const refundInfo = order.refundAccountNumber
        ? `${order.refundBankName} • ${order.refundAccountNumber} (${order.refundAccountName})`
        : 'Not provided yet';

      const waReminder = encodeURIComponent(
        over
          ? `Hello ${order.customerName}, gentle reminder from Mario Collections (Babcock): your rented ${order.outfit} (#${order.id}) was due back on ${order.returnDate}. Please return it promptly so we can inspect and process your caution fee.`
          : `Hello ${order.customerName}, Mario Collections × Babcock Investment Group here! Reminder for your rental #${order.id} (${order.outfit}): Date of Use ${order.rentDate}, Expected Return ${order.returnDate}. Return within 3 days to receive your ${formatNaira(order.cautionFeePaid || 0)} caution fee refund within 24 hours.`
      );

      let primaryBtns = '';
      if (order.status === 'Awaiting Bank Confirmation') {
        primaryBtns = `<button type="button" class="btn-primary btn-rental-action" data-id="${order.id}" data-action="release">✓ Counter-Sign & Release</button>`;
      } else if (order.status === 'Approved / Dispatched') {
        primaryBtns = `
          <button type="button" class="btn-primary btn-rental-action" data-id="${order.id}" data-action="refund">✓ Returned & Refund Caution</button>
          <button type="button" class="btn-outline btn-rental-action" data-id="${order.id}" data-action="forfeit" style="color:#991b1b; border-color:#fecaca;">✕ Forfeit Caution</button>
        `;
      } else if ((order.cautionStatus || 'Held') === 'Held') {
        primaryBtns = `<button type="button" class="btn-primary btn-rental-action" data-id="${order.id}" data-action="refund">✓ Refund Caution Fee</button>`;
      } else {
        primaryBtns = `<span style="font-size:0.74rem; color:#166534; font-weight:600;">✓ Closed (${order.cautionStatus})</span>`;
      }

      const academicLine = [order.matricNumber, order.course, order.department].filter(Boolean).join(' • ');

      return `
        <article class="order-card" style="${over ? 'border-color:#fca5a5;' : ''}">
          <div class="order-top">
            <div>
              <span class="order-id">#${order.id} ${order.managerSigned ? '• ✓ CONTRACT SIGNED' : '• UNSIGNED'} ${order.studentIdUrl ? '• 🪪 ID ATTACHED' : ''}</span>
              <h3 class="order-customer">${order.customerName}</h3>
              <span style="font-size:0.74rem; color:#6b7280; display:block;">${academicLine || (order.email || '')} • ${order.phone}</span>
            </div>
            ${statusBadge}
          </div>

          <div class="order-meta-grid">
            <div class="meta-item">
              <span>OUTFIT RENTED</span>
              <strong>${order.outfit}</strong>
            </div>
            <div class="meta-item">
              <span>DATE OF USE ➔ RETURN (+3D)</span>
              <strong style="${over ? 'color:#991b1b;' : ''}">${order.rentDate} ➔ ${order.returnDate}</strong>
            </div>
            <div class="meta-item">
              <span>BABCOCK HALL &amp; ROOM</span>
              <strong>${order.hall}, Rm ${order.room}</strong>
            </div>
            <div class="meta-item">
              <span>CAUTION FEE (${order.cautionStatus || 'Held'})</span>
              <strong>${formatNaira(order.cautionFeePaid || 0)}</strong>
              <span style="display:block; font-size:0.68rem; color:#6b7280; margin-top:2px;">Refund to: ${refundInfo}</span>
            </div>
          </div>

          <div class="order-actions">
            ${primaryBtns}
            <button type="button" class="btn-outline btn-rental-contract" data-id="${order.id}">📄 Contract</button>
            <a href="https://wa.me/${(order.phone || '').replace(/[^0-9]/g, '')}?text=${waReminder}" target="_blank" class="btn-wa">💬 Reminder</a>
          </div>
        </article>
      `;
    }).join('');

    feed.querySelectorAll('.btn-rental-action').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        const action = e.currentTarget.dataset.action;
        let payload = {};
        if (action === 'release') payload = { status: 'Approved / Dispatched', managerSigned: true };
        else if (action === 'refund') payload = { status: 'Returned', cautionStatus: 'Refunded' };
        else if (action === 'forfeit') payload = { status: 'Returned', cautionStatus: 'Forfeited (Late/Damage)' };

        const updated = await apiPatch(`/api/orders/${encodeURIComponent(id)}`, payload);
        const idx = orders.findIndex(o => o.id === id);
        if (idx >= 0) orders[idx] = updated;
        renderOrders();
        refreshWhatsAppLogsQuietly();
      });
    });

    feed.querySelectorAll('.btn-rental-contract').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const order = orders.find(o => o.id === e.currentTarget.dataset.id);
        if (order) openReceiptModal(order);
      });
    });
  }

  document.querySelectorAll('#rental-filters .f-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#rental-filters .f-pill').forEach(p => p.classList.remove('is-active'));
      pill.classList.add('is-active');
      currentRentalFilter = pill.dataset.rfilter;
      renderRentals();
    });
  });

  document.querySelectorAll('#order-filters .f-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#order-filters .f-pill').forEach(p => p.classList.remove('is-active'));
      pill.classList.add('is-active');
      currentOrderFilter = pill.dataset.status;
      renderOrders();
    });
  });

  // Signed Contract & Official Receipt Modal (Mario Collections × Babcock Investment Group)
  const receiptModal = document.getElementById('receipt-modal');
  function openReceiptModal(order) {
    const isBuy = order.mode === 'buy';
    document.getElementById('modal-order-title').textContent = isBuy
      ? `Official Sales Receipt • #${order.id}`
      : `Official Rental Contract & Receipt • #${order.id}`;
    const body = document.getElementById('modal-receipt-body');

    const studentIdImgHtml = order.studentIdUrl
      ? `<div><strong style="font-size:0.72rem; color:#2c0813; display:block; margin-bottom:4px;">🪪 BABCOCK STUDENT ID CARD</strong><img src="${order.studentIdUrl}" style="width:100%; max-height:180px; object-fit:contain; border:1px solid #dfd7c5; border-radius:6px; background:#fff;" alt="Babcock Student ID Card"></div>`
      : '';

    const transferImgHtml = order.receiptUrl
      ? `<div><strong style="font-size:0.72rem; color:#6b7280; display:block; margin-bottom:4px;">UPLOADED BANK TRANSFER PROOF</strong><img src="${order.receiptUrl}" style="width:100%; max-height:180px; object-fit:contain; border:1px solid #e5e7eb; border-radius:6px; background:#fff;" alt="Uploaded Transfer Receipt"></div>`
      : '';

    const proofsGridHtml = (studentIdImgHtml || transferImgHtml)
      ? `<div style="display:grid; grid-template-columns:${studentIdImgHtml && transferImgHtml ? '1fr 1fr' : '1fr'}; gap:0.75rem; margin-bottom:0.85rem;">${studentIdImgHtml}${transferImgHtml}</div>`
      : '';

    const sigHtml = order.customerSignature
      ? `<img src="${order.customerSignature}" style="height:48px; max-width:160px; object-fit:contain;" alt="Customer Signature">`
      : `<span style="font-style:italic; color:#6b7280; font-size:0.78rem;">Digitally Accepted</span>`;

    const mgrSigHtml = order.managerSigned
      ? `<div style="font-family:var(--font-serif); font-style:italic; font-size:1.1rem; color:#2c0813;">Mario Collections</div><span style="font-size:0.65rem; color:#166534;">Signed ${order.managerSignedAt || 'Verified'}</span>`
      : `<button type="button" class="btn-primary" id="btn-modal-countersign" style="font-size:0.72rem; padding:0.35rem 0.7rem;">✓ Counter-Sign Now</button>`;

    const refundLine = order.refundAccountNumber
      ? `${order.refundBankName} • ${order.refundAccountNumber} (${order.refundAccountName})`
      : 'Not provided';

    body.innerHTML = `
      <div id="printable-contract" style="background:#faf5ea; border:1px solid #dfd7c5; padding:1rem; border-radius:6px; margin-bottom:0.9rem;">
        <div style="text-align:center; border-bottom:1.5px solid #2c0813; padding-bottom:0.55rem; margin-bottom:0.75rem;">
          <strong style="font-size:0.78rem; letter-spacing:0.04em; color:#2c0813;">RENTALS FROM MARIO COLLECTIONS IN COLLABORATION WITH BABCOCK INVESTMENT GROUP</strong>
          <div style="font-size:0.7rem; color:#6b7280;">Official Digital Contract & Receipt • #${order.id}</div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.4rem 0.75rem; font-size:0.78rem; color:#111827; margin-bottom:0.75rem;">
          <div><strong>Name:</strong> ${order.customerName}</div>
          <div><strong>Matric No:</strong> ${order.matricNumber || '—'}</div>
          <div><strong>Course:</strong> ${order.course || '—'}</div>
          <div><strong>Department:</strong> ${order.department || '—'}</div>
          <div><strong>Phone:</strong> ${order.phone}</div>
          <div><strong>Hall & Room:</strong> ${order.hall}, Rm ${order.room}</div>
          <div style="grid-column:1/-1;"><strong>Item Rented:</strong> ${order.outfit}</div>
          <div><strong>Date of Rental:</strong> ${order.dateOfRental || order.createdAt?.slice(0, 10) || '—'}</div>
          <div><strong>Date of Use:</strong> ${order.rentDate}</div>
          <div><strong>Expected Return:</strong> ${order.returnDate}</div>
          <div><strong>Amount Paid:</strong> ${formatNaira(order.amountPaid || order.total)}</div>
          <div><strong>Caution Fee Paid:</strong> ${formatNaira(order.cautionFeePaid || 0)} (${order.cautionStatus || 'Held'})</div>
          <div style="grid-column:1/-1;"><strong>Refund Bank Details:</strong> ${refundLine}</div>
        </div>

        <div style="font-size:0.68rem; color:#4b5563; border-top:1px dashed #c8bea9; padding-top:0.5rem; margin-bottom:0.75rem;">
          <strong>Terms Agreed (8 Clauses):</strong> 3-day return after use • 24hr caution fee refund • Late/minor damage forfeits caution fee • Loss/major damage billed at full item cost • Official receipt issued.
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; padding-top:0.5rem; border-top:1px solid #dfd7c5; text-align:center;">
          <div>
            <div style="min-height:48px; display:flex; align-items:center; justify-content:center;">${sigHtml}</div>
            <div style="border-top:1px solid #9ca3af; font-size:0.68rem; color:#6b7280; padding-top:2px;">Customer Signature</div>
          </div>
          <div>
            <div style="min-height:48px; display:flex; flex-direction:column; align-items:center; justify-content:center;">${mgrSigHtml}</div>
            <div style="border-top:1px solid #9ca3af; font-size:0.68rem; color:#6b7280; padding-top:2px;">Manager Signature</div>
          </div>
        </div>
      </div>

      ${proofsGridHtml}

      <div style="display:flex; gap:0.5rem; flex-wrap:wrap; justify-content:space-between; align-items:center;">
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button type="button" class="btn-outline" id="btn-caution-refunded" style="font-size:0.72rem; color:#166534;">✓ Caution Refunded</button>
          <button type="button" class="btn-outline" id="btn-caution-forfeited" style="font-size:0.72rem; color:#991b1b;">✕ Caution Forfeited</button>
        </div>
        <button type="button" class="btn-primary" id="btn-print-receipt" style="font-size:0.74rem;">🖨️ Print / Save Receipt</button>
      </div>
    `;

    document.getElementById('btn-modal-countersign')?.addEventListener('click', async () => {
      const updated = await apiPatch(`/api/orders/${encodeURIComponent(order.id)}`, {
        status: 'Approved / Dispatched',
        managerSigned: true
      });
      const idx = orders.findIndex(o => o.id === order.id);
      if (idx >= 0) orders[idx] = updated;
      renderOrders();
      refreshWhatsAppLogsQuietly();
      openReceiptModal(updated);
    });

    document.getElementById('btn-caution-refunded')?.addEventListener('click', async () => {
      const updated = await apiPatch(`/api/orders/${encodeURIComponent(order.id)}`, {
        status: 'Returned',
        cautionStatus: 'Refunded'
      });
      const idx = orders.findIndex(o => o.id === order.id);
      if (idx >= 0) orders[idx] = updated;
      renderOrders();
      refreshWhatsAppLogsQuietly();
      openReceiptModal(updated);
    });

    document.getElementById('btn-caution-forfeited')?.addEventListener('click', async () => {
      const updated = await apiPatch(`/api/orders/${encodeURIComponent(order.id)}`, {
        status: 'Returned',
        cautionStatus: 'Forfeited (Late/Damage)'
      });
      const idx = orders.findIndex(o => o.id === order.id);
      if (idx >= 0) orders[idx] = updated;
      renderOrders();
      refreshWhatsAppLogsQuietly();
      openReceiptModal(updated);
    });

    document.getElementById('btn-print-receipt')?.addEventListener('click', () => window.print());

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
    'Accessories': { chips: ['One Size'], note: 'Accessories default to One Size (or add manual sizes below).' },
    'Fans': { chips: ['One Size'], note: 'Hand fans default to One Size (or add manual sizes below).' },
    'Shoes': { chips: ['EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44', 'EU 45', 'EU 46'], note: 'Footwear displays EU sizing mapped to UK/US/cm in the student Size Guide.' },
    'Gowns': { chips: ['UK 6 (XS)', 'UK 8 (S)', 'UK 10 (M)', 'UK 12 (L)', 'UK 14 (XL)', 'UK 16 (XXL)'], note: 'Gowns display UK/International dress sizing + Bust/Waist/Hip Size Guide.' },
    'Female Traditional': { chips: ['UK 8 (S)', 'UK 10 (M)', 'UK 12 (L)', 'UK 14 (XL)', 'UK 16 (XXL)'], note: 'Female Traditional displays UK/International sizing + Bust/Waist/Hip chart.' },
    'default': { chips: ['46 (S)', '48-50 (M)', '50-52 (L)', '52-54 (XL)', '56 (XXL)'], note: 'Suits & Male Traditional display EU/International sizing + Chest/Waist/Shoulder chart.' }
  };

  compCategory?.addEventListener('change', () => {
    const preset = SIZE_PRESETS[compCategory.value] || SIZE_PRESETS.default;
    sizeChipsBox.innerHTML = preset.chips.map((sz, i) =>
      `<label class="chip-check"><input type="checkbox" value="${sz}" ${i === 0 || sz.includes('50-52') ? 'checked' : ''}><span>${sz}</span></label>`
    ).join('');
    categoryRuleNote.textContent = preset.note;
  });

  // Manual / Custom Size Entry for Mario Admin
  function addCustomSizeChip() {
    const input = document.getElementById('comp-custom-size');
    const raw = (input?.value || '').trim();
    if (!raw || !sizeChipsBox) return;
    const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
    parts.forEach(sz => {
      const existing = Array.from(sizeChipsBox.querySelectorAll('input')).find(i => i.value.toLowerCase() === sz.toLowerCase());
      if (existing) {
        existing.checked = true;
      } else {
        const lbl = document.createElement('label');
        lbl.className = 'chip-check';
        lbl.innerHTML = `<input type="checkbox" value="${sz.replace(/"/g, '&quot;')}" checked><span>${sz}</span>`;
        sizeChipsBox.appendChild(lbl);
      }
    });
    input.value = '';
  }

  document.getElementById('btn-add-custom-size')?.addEventListener('click', addCustomSizeChip);
  document.getElementById('comp-custom-size')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCustomSizeChip();
    }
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
    const fitProfile = document.getElementById('comp-fit-profile')?.value || '';
    const measureNote = (document.getElementById('comp-measure-note')?.value || '').trim();
    const fitSuffix = [fitProfile ? `Fit: ${fitProfile}` : '', measureNote ? `Measurements: ${measureNote}` : ''].filter(Boolean).join(' • ');
    const finalDesc = (desc || 'Bespoke piece available for Babcock campus rental or outright purchase.') + (fitSuffix ? ` (${fitSuffix})` : '');
    const payload = {
      title,
      category: compCategory.value,
      listingType,
      buyPrice: listingType === 'rent_only' ? 0 : parseInt(document.getElementById('comp-buy-price').value || '0', 10),
      rentPrice: listingType === 'buy_only' ? 0 : parseInt(document.getElementById('comp-rent-price').value || '0', 10),
      deposit: listingType === 'buy_only' ? 0 : parseInt(document.getElementById('comp-deposit').value || '0', 10),
      qty: parseInt(document.getElementById('comp-qty').value || '1', 10),
      inStock: isDraft ? false : compInStock.checked,
      sizes: checkedSizes.length ? checkedSizes : ['50-52 (L)'],
      image: uploadedCoverUrl || 'assets/red-suit-shop.jpg',
      desc: finalDesc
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
            <button type="button" class="btn-outline btn-edit-price" data-id="${item.id}" style="padding:0.3rem 0.6rem; font-size:0.72rem;">Edit</button>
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
        document.getElementById('price-modal-title').textContent = `Edit Outfit • ${item.title}`;
        document.getElementById('edit-title').value = item.title;
        document.getElementById('edit-category').value = item.category;
        document.getElementById('edit-listing-type').value = item.listingType || 'both';
        document.getElementById('edit-buy').value = item.buyPrice;
        document.getElementById('edit-rent').value = item.rentPrice;
        document.getElementById('edit-deposit').value = item.deposit;
        document.getElementById('edit-sizes').value = (item.sizes || []).join(', ');
        document.getElementById('edit-desc').value = item.desc || '';
        priceModal.classList.add('is-open');
      });
    });

    tbody.querySelectorAll('.btn-delete-item').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        const item = catalog.find(i => i.id === id);
        if (!confirm(`Delete "${item ? item.title : id}" from the live shop? This cannot be undone.`)) return;
        await apiDelete(`/api/products/${encodeURIComponent(id)}`);
        catalog = catalog.filter(i => i.id !== id);
        renderInventory();
      });
    });
  }

  invSearch?.addEventListener('input', renderInventory);
  document.getElementById('orders-search')?.addEventListener('input', renderOrders);
  document.getElementById('rentals-search')?.addEventListener('input', renderRentals);
  document.getElementById('btn-close-price-modal')?.addEventListener('click', () => priceModal.classList.remove('is-open'));

  document.getElementById('quick-price-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-item-id').value;
    const rawSizes = document.getElementById('edit-sizes').value.split(',').map(s => s.trim()).filter(Boolean);
    const updated = await apiPatch(`/api/products/${encodeURIComponent(id)}`, {
      title: document.getElementById('edit-title').value.trim(),
      category: document.getElementById('edit-category').value,
      listingType: document.getElementById('edit-listing-type').value,
      buyPrice: parseInt(document.getElementById('edit-buy').value || '0', 10),
      rentPrice: parseInt(document.getElementById('edit-rent').value || '0', 10),
      deposit: parseInt(document.getElementById('edit-deposit').value || '0', 10),
      sizes: rawSizes.length ? rawSizes : ['One Size'],
      desc: document.getElementById('edit-desc').value.trim()
    });
    const item = catalog.find(i => i.id === id);
    if (item) Object.assign(item, updated);
    renderInventory();
    priceModal.classList.remove('is-open');
  });

  // CSV Export Helper
  function exportOrdersCsv(rows, filename) {
    const headers = ['Order ID', 'Date', 'Mode', 'Customer', 'Matric', 'Phone', 'Hall', 'Room', 'Outfit', 'Use Date', 'Return Date', 'Amount Paid', 'Caution Fee', 'Caution Status', 'Status', 'Manager Signed'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(esc).join(',')].concat(
      rows.map(o => [
        o.id, (o.createdAt || '').slice(0, 10), o.mode, o.customerName, o.matricNumber, o.phone,
        o.hall, o.room, o.outfit, o.rentDate, o.returnDate, o.amountPaid || o.total,
        o.cautionFeePaid || 0, o.cautionStatus || '', o.status, o.managerSigned ? 'Yes' : 'No'
      ].map(esc).join(','))
    ).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  document.getElementById('btn-export-orders-csv')?.addEventListener('click', () => {
    exportOrdersCsv(orders, `mario-babcock-orders-${new Date().toISOString().slice(0, 10)}.csv`);
  });
  document.getElementById('btn-export-rentals-csv')?.addEventListener('click', () => {
    exportOrdersCsv(orders.filter(o => (o.mode || 'rent') !== 'buy'), `mario-babcock-rentals-${new Date().toISOString().slice(0, 10)}.csv`);
  });

  // Walk-In Campus Rental Modal
  const walkinModal = document.getElementById('walkin-modal');
  const wiProduct = document.getElementById('wi-product');
  const wiRentDate = document.getElementById('wi-rent-date');
  const wiReturnDate = document.getElementById('wi-return-date');

  function syncWalkInPrices() {
    const prod = catalog.find(p => p.id === wiProduct?.value);
    if (!prod) return;
    document.getElementById('wi-amount').value = prod.rentPrice || prod.buyPrice || 0;
    document.getElementById('wi-caution').value = prod.deposit || 0;
  }

  document.getElementById('btn-open-walkin')?.addEventListener('click', () => {
    if (wiProduct) {
      const rentable = catalog.filter(p => p.inStock && p.qty > 0 && p.listingType !== 'buy_only');
      wiProduct.innerHTML = rentable.map(p => `<option value="${p.id}">${p.title} (${formatNaira(p.rentPrice)} + ${formatNaira(p.deposit)} caution • Qty ${p.qty})</option>`).join('');
      syncWalkInPrices();
    }
    const today = new Date();
    const ret = new Date(today);
    ret.setDate(ret.getDate() + 3);
    if (wiRentDate) wiRentDate.value = today.toISOString().slice(0, 10);
    if (wiReturnDate) wiReturnDate.value = ret.toISOString().slice(0, 10);
    walkinModal?.classList.add('is-open');
  });

  wiProduct?.addEventListener('change', syncWalkInPrices);
  wiRentDate?.addEventListener('change', (e) => {
    if (!e.target.value || !wiReturnDate) return;
    const d = new Date(e.target.value + 'T00:00:00');
    d.setDate(d.getDate() + 3);
    wiReturnDate.value = d.toISOString().slice(0, 10);
  });
  document.getElementById('btn-close-walkin')?.addEventListener('click', () => walkinModal?.classList.remove('is-open'));

  document.getElementById('walkin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const prod = catalog.find(p => p.id === wiProduct.value);
    const amountPaid = parseInt(document.getElementById('wi-amount').value || '0', 10);
    const cautionFeePaid = parseInt(document.getElementById('wi-caution').value || '0', 10);
    const hallRaw = document.getElementById('wi-hall').value.trim();
    const [hallPart, roomPart] = hallRaw.includes(',') ? hallRaw.split(',') : [hallRaw, 'Walk-In'];
    const created = await apiPost('/api/orders', {
      customerName: document.getElementById('wi-name').value.trim(),
      matricNumber: document.getElementById('wi-matric').value.trim(),
      phone: document.getElementById('wi-phone').value.trim(),
      hall: hallPart.trim(),
      room: (roomPart || 'Walk-In').trim(),
      rentDate: wiRentDate.value,
      returnDate: wiReturnDate.value,
      outfit: prod ? prod.title : 'Walk-In Rental',
      productId: prod ? prod.id : '',
      mode: 'rent',
      amountPaid,
      cautionFeePaid,
      total: amountPaid + cautionFeePaid,
      refundBankName: document.getElementById('wi-refund').value.trim(),
      status: 'Approved / Dispatched',
      managerSigned: true,
      bankRef: 'Walk-In Campus Payment'
    });
    orders.unshift(created);
    walkinModal?.classList.remove('is-open');
    document.getElementById('walkin-form').reset();
    await refreshAllData();
  });

  // Reviews Moderation Panel
  function renderReviewsPanel() {
    const badge = document.getElementById('badge-reviews-count');
    if (badge) badge.textContent = allReviews.length;
    const listEl = document.getElementById('admin-reviews-list');
    if (!listEl) return;
    if (allReviews.length === 0) {
      listEl.innerHTML = `<div class="lb-card" style="text-align:center; color:#6b7280;">No student reviews yet.</div>`;
      return;
    }
    listEl.innerHTML = allReviews.map(r => `
      <div class="lb-card" style="display:flex; justify-content:space-between; align-items:flex-start; gap:1rem;">
        <div>
          <div style="font-size:0.84rem; margin-bottom:0.2rem;">
            <strong style="color:#2c0813;">${r.reviewerName}</strong>
            <span style="color:#6b7280;"> • ${r.verifiedHall || 'Babcock Student'} • </span>
            <strong style="color:#b45309;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</strong>
          </div>
          <div style="font-size:0.74rem; color:#6b7280; margin-bottom:0.35rem;">Outfit: <strong>${r.productTitle || r.productId}</strong></div>
          <p style="font-size:0.82rem; color:#374151; line-height:1.45;">${r.comment}</p>
        </div>
        <button type="button" class="btn-outline btn-del-review" data-id="${r.id}" style="color:#dc2626; font-size:0.74rem; white-space:nowrap;">Delete</button>
      </div>
    `).join('');
    listEl.querySelectorAll('.btn-del-review').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.id;
        if (!confirm('Remove this student review from the live storefront?')) return;
        await apiDelete(`/api/reviews/${encodeURIComponent(id)}`);
        allReviews = allReviews.filter(r => r.id !== id);
        renderReviewsPanel();
      });
    });
  }

  document.getElementById('btn-refresh-reviews')?.addEventListener('click', async () => {
    allReviews = await apiGet('/api/reviews');
    renderReviewsPanel();
  });

  // Store Settings Panel
  function renderSettingsPanel() {
    const setVal = (id, v) => { const e = document.getElementById(id); if (e) e.value = v || ''; };
    setVal('set-bank-name', storeSettings.bankName);
    setVal('set-bank-acct', storeSettings.bankAccountNumber);
    setVal('set-bank-acct-name', storeSettings.bankAccountName);
    setVal('set-wa-num', storeSettings.whatsappNumber);
    setVal('set-pickup-addr', storeSettings.pickupAddress);
    setVal('set-pickup-hours', storeSettings.pickupHours);
    setVal('set-ig', storeSettings.instagramHandle);
  }

  document.getElementById('store-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-save-settings');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    storeSettings = await apiPatch('/api/settings', {
      bankName: document.getElementById('set-bank-name').value.trim(),
      bankAccountNumber: document.getElementById('set-bank-acct').value.trim(),
      bankAccountName: document.getElementById('set-bank-acct-name').value.trim(),
      whatsappNumber: document.getElementById('set-wa-num').value.trim(),
      pickupAddress: document.getElementById('set-pickup-addr').value.trim(),
      pickupHours: document.getElementById('set-pickup-hours').value.trim(),
      instagramHandle: document.getElementById('set-ig').value.trim()
    });
    btn.disabled = false;
    btn.textContent = 'Save Live Store Settings';
    const msg = document.getElementById('settings-saved-msg');
    if (msg) {
      msg.style.display = 'inline';
      setTimeout(() => { msg.style.display = 'none'; }, 3000);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      receiptModal?.classList.remove('is-open');
      priceModal?.classList.remove('is-open');
      walkinModal?.classList.remove('is-open');
      logoutModal?.classList.remove('is-open');
    }
  });

  // ==========================================================================
  // META WHATSAPP CLOUD API PANEL
  // ==========================================================================
  function renderWhatsAppPanel() {
    const badge = document.getElementById('badge-wa-logs');
    if (badge) badge.textContent = waLogs.length;

    const pill = document.getElementById('wa-api-mode-pill');
    if (pill && waStatus) {
      if (waStatus.configured) {
        pill.innerHTML = `<span class="dot"></span> Meta Cloud API: LIVE (${waStatus.apiVersion})`;
        pill.style.background = '#dcfce7';
        pill.style.color = '#166534';
      } else {
        pill.innerHTML = `<span class="dot" style="background:#d97706;"></span> Demo Log Mode (Add Vercel Env Vars for Live)`;
        pill.style.background = '#fef3c7';
        pill.style.color = '#92400e';
      }
    }

    const listEl = document.getElementById('wa-logs-list');
    if (!listEl) return;

    if (waLogs.length === 0) {
      listEl.innerHTML = `<p style="font-size:0.82rem; color:#6b7280; text-align:center; padding:1.5rem;">No automated WhatsApp alerts dispatched yet. Submit an order on the storefront or send a test alert above.</p>`;
      return;
    }

    listEl.innerHTML = waLogs.map(log => {
      const isLive = log.deliveryStatus === 'sent_via_meta';
      const badgeBg = isLive ? '#dcfce7' : log.deliveryStatus === 'demo_logged' ? '#fef3c7' : '#fee2e2';
      const badgeColor = isLive ? '#166534' : log.deliveryStatus === 'demo_logged' ? '#92400e' : '#991b1b';
      return `
        <div style="border:1px solid #e5e7eb; border-radius:8px; padding:0.85rem 1rem; background:#fafafa;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem; flex-wrap:wrap; gap:0.4rem;">
            <div style="font-size:0.8rem;">
              <strong style="color:#2c0813;">${log.recipientRole}</strong>
              <span style="color:#6b7280;"> • +${log.recipientPhone} • Order #${log.orderId}</span>
            </div>
            <span style="font-size:0.68rem; font-weight:700; padding:0.2rem 0.55rem; border-radius:99px; background:${badgeBg}; color:${badgeColor};">${log.deliveryStatus}</span>
          </div>
          <pre style="font-family:inherit; white-space:pre-wrap; font-size:0.78rem; color:#374151; line-height:1.45; background:#fff; padding:0.6rem 0.75rem; border-radius:6px; border:1px solid #f3f4f6;">${log.messageBody}</pre>
        </div>
      `;
    }).join('');
  }

  document.getElementById('btn-refresh-wa')?.addEventListener('click', async () => {
    waLogs = await apiGet('/api/whatsapp/logs');
    renderWhatsAppPanel();
  });

  document.getElementById('wa-test-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-wa-test-send');
    btn.disabled = true;
    btn.textContent = 'Sending...';
    await apiPost('/api/whatsapp/test', {
      phone: document.getElementById('wa-test-phone').value.trim(),
      message: document.getElementById('wa-test-msg').value.trim()
    });
    waLogs = await apiGet('/api/whatsapp/logs');
    renderWhatsAppPanel();
    btn.disabled = false;
    btn.textContent = 'Send Test Message';
  });

  // ==========================================================================
  // SECURE ADMIN LOGIN GATE & SESSION MANAGEMENT
  // ==========================================================================
  const loginGate = document.getElementById('admin-login-gate');
  const adminShell = document.getElementById('admin-shell');
  const loginForm = document.getElementById('admin-login-form');
  const pwInput = document.getElementById('admin-password-input');
  const loginError = document.getElementById('admin-login-error');

  function showAdminUI() {
    if (loginGate) loginGate.style.display = 'none';
    if (adminShell) adminShell.style.display = 'flex';
  }

  function showLoginGate() {
    if (adminShell) adminShell.style.display = 'none';
    if (loginGate) loginGate.style.display = 'flex';
  }

  document.getElementById('btn-toggle-pw')?.addEventListener('click', (e) => {
    if (!pwInput) return;
    const isPw = pwInput.type === 'password';
    pwInput.type = isPw ? 'text' : 'password';
    e.currentTarget.textContent = isPw ? 'Hide' : 'Show';
  });

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-admin-signin');
    if (loginError) loginError.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'Verifying...';

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwInput.value })
      });
      const data = await res.json();
      if (!res.ok) {
        if (loginError) {
          loginError.textContent = data.error || 'Incorrect password. Please try again.';
          loginError.style.display = 'block';
        }
        btn.disabled = false;
        btn.textContent = 'Sign In to Admin Portal';
        return;
      }
      pwInput.value = '';
      showAdminUI();
      await refreshAllData();
    } catch (err) {
      if (loginError) {
        loginError.textContent = 'Connection error. Please try again.';
        loginError.style.display = 'block';
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In to Admin Portal';
    }
  });

  document.getElementById('btn-confirm-logout')?.addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
    logoutModal?.classList.remove('is-open');
    showLoginGate();
  });

  // Boot: Check Backend Session Before Unlocking Admin UI
  (async function bootAdmin() {
    try {
      const me = await apiGet('/api/admin/me');
      if (me.authenticated) {
        showAdminUI();
        await refreshAllData();
      } else {
        showLoginGate();
      }
    } catch (err) {
      showLoginGate();
    }
  })();
})();
