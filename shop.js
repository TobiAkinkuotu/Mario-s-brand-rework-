(() => {
  'use strict';

  const formatNaira = (amt) => `₦${Number(amt || 0).toLocaleString('en-NG')}`;

  let products = [];
  let activeCategory = 'All Products';
  let activeMode = 'all'; // 'all', 'buy_only', 'rent'
  let searchQuery = '';
  let selectedProduct = null;
  let selectedBookingMode = 'rent';
  let selectedSize = '';
  const likedIds = new Set();

  const gridEl = document.getElementById('shop-product-grid');
  const countLabel = document.getElementById('shop-count-label');
  const searchInput = document.getElementById('shop-search');
  const drawer = document.getElementById('booking-drawer');

  async function loadProducts() {
    const res = await fetch('/api/products');
    products = await res.json();
    renderGrid();
  }

  function renderGrid() {
    const filtered = products.filter(p => {
      const catMatch = activeCategory === 'All Products' || p.category === activeCategory;
      const q = searchQuery.toLowerCase();
      const searchMatch = !q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      const lt = p.listingType || 'both';
      const modeMatch = activeMode === 'all'
        || (activeMode === 'buy_only' && lt === 'buy_only')
        || (activeMode === 'rent' && (lt === 'both' || lt === 'rent_only'));
      return catMatch && searchMatch && modeMatch;
    });

    if (countLabel) {
      const inStockCount = filtered.filter(p => p.inStock).length;
      countLabel.textContent = `${filtered.length} pieces (${inStockCount} in stock for Babcock events)`;
    }

    if (filtered.length === 0) {
      gridEl.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:3rem; color:#756e64;">No pieces found in this filter. Upload one in the Admin Portal!</div>`;
      return;
    }

    gridEl.innerHTML = filtered.map(p => {
      const lt = p.listingType || 'both';
      let badgeHtml = '';
      if (!p.inStock) {
        badgeHtml = `<span class="stock-ribbon">OUT OF STOCK</span>`;
      } else if (lt === 'buy_only') {
        badgeHtml = `<span class="stock-ribbon" style="background:#111827;">BUY ONLY</span>`;
      } else if (lt === 'rent_only') {
        badgeHtml = `<span class="stock-ribbon" style="background:#4e1424;">RENT ONLY</span>`;
      }

      let priceHtml = '';
      if (lt === 'buy_only') {
        priceHtml = `${formatNaira(p.buyPrice)} <span class="rent-part">• Outright Purchase Only</span>`;
      } else if (lt === 'rent_only') {
        priceHtml = `${formatNaira(p.rentPrice)} <span class="rent-part">rental (+${formatNaira(p.deposit)} refundable deposit)</span>`;
      } else {
        priceHtml = `${formatNaira(p.buyPrice)} <span class="rent-part">or rent ${formatNaira(p.rentPrice)} (+${formatNaira(p.deposit)} dep.)</span>`;
      }

      const ratingHtml = p.reviewCount > 0
        ? `<div style="font-size:0.74rem; color:#b45309; margin-bottom:0.2rem;">★ ${p.avgRating} <span style="color:#756e64;">(${p.reviewCount} review${p.reviewCount > 1 ? 's' : ''})</span></div>`
        : '';

      return `
        <article class="shop-card ${p.inStock ? '' : 'is-out'}" data-id="${p.id}">
          <div class="card-img-wrap">
            <img src="${p.image}" alt="${p.title}" loading="lazy">
            ${badgeHtml}
            <button type="button" class="heart-btn ${likedIds.has(p.id) ? 'is-liked' : ''}" data-like="${p.id}" aria-label="Save">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="${likedIds.has(p.id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            </button>
          </div>
          <div class="card-cat">${p.category}</div>
          <h3 class="card-title">${p.title}</h3>
          ${ratingHtml}
          <div class="card-price-line">${priceHtml}</div>
        </article>
      `;
    }).join('');

    gridEl.querySelectorAll('.heart-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.like;
        if (likedIds.has(id)) likedIds.delete(id);
        else likedIds.add(id);
        renderGrid();
      });
    });

    gridEl.querySelectorAll('.shop-card').forEach(card => {
      card.addEventListener('click', () => {
        const item = products.find(p => p.id === card.dataset.id);
        if (item) openBookingDrawer(item);
      });
    });
  }

  function setCategory(cat) {
    activeCategory = cat;
    document.querySelectorAll('.cat-tab, .nav-cat-link').forEach(el => {
      el.classList.toggle('is-active', el.dataset.cat === cat);
    });
    renderGrid();
  }

  document.querySelectorAll('.cat-tab, .nav-cat-link').forEach(el => {
    el.addEventListener('click', () => setCategory(el.dataset.cat));
  });

  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      activeMode = btn.dataset.mode;
      renderGrid();
    });
  });

  searchInput?.addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    renderGrid();
  });

  // ==========================================================================
  // BOOKING DRAWER, DISCLOSURE & REVIEWS
  // ==========================================================================
  async function loadProductReviews(productId) {
    const listEl = document.getElementById('dr-reviews-list');
    const avgEl = document.getElementById('dr-reviews-avg');
    const res = await fetch(`/api/products/${encodeURIComponent(productId)}/reviews`);
    const reviews = await res.json();

    if (reviews.length === 0) {
      avgEl.textContent = 'No reviews yet';
      listEl.innerHTML = `<p style="font-size:0.78rem; color:#756e64;">Be the first Babcock student to review this piece.</p>`;
      return;
    }

    const avg = (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1);
    avgEl.textContent = `★ ${avg} (${reviews.length})`;
    listEl.innerHTML = reviews.map(r => `
      <div style="background:#fff; border:1px solid #e5ddce; padding:0.65rem 0.8rem; border-radius:3px;">
        <div style="display:flex; justify-content:space-between; font-size:0.74rem; margin-bottom:0.2rem;">
          <strong style="color:#2c0813;">${r.reviewerName} <span style="font-weight:400; color:#756e64;">• ${r.verifiedHall}</span></strong>
          <span style="color:#b45309;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
        </div>
        <p style="font-size:0.78rem; color:#474139; line-height:1.4;">${r.comment}</p>
      </div>
    `).join('');
  }

  function openBookingDrawer(item) {
    selectedProduct = item;
    const lt = item.listingType || 'both';
    selectedBookingMode = lt === 'buy_only' ? 'buy' : 'rent';

    const sizes = (item.sizes && item.sizes.length) ? item.sizes : ['One Size'];
    selectedSize = sizes[0];

    document.getElementById('dr-category').textContent = item.category;
    document.getElementById('dr-title').textContent = item.title;
    document.getElementById('dr-image').src = item.image;
    document.getElementById('dr-desc').textContent = item.desc || '';

    const pill = document.getElementById('dr-disclosure-pill');
    const modeSwitch = document.getElementById('dr-mode-switch');
    if (lt === 'buy_only') {
      pill.textContent = 'BUY ONLY — OUTRIGHT PURCHASE';
      pill.style.background = '#111827';
      modeSwitch.style.display = 'none';
    } else if (lt === 'rent_only') {
      pill.textContent = 'RENT ONLY — BABCOCK EVENT RENTAL';
      pill.style.background = '#4e1424';
      modeSwitch.style.display = 'none';
    } else {
      pill.textContent = 'AVAILABLE TO BUY OR RENT';
      pill.style.background = '#2c0813';
      modeSwitch.style.display = 'grid';
    }

    const chipsBox = document.getElementById('dr-size-chips');
    chipsBox.innerHTML = sizes.map(sz =>
      `<button type="button" class="dr-size-btn ${sz === selectedSize ? 'is-active' : ''}" data-sz="${sz}">${sz}</button>`
    ).join('');

    chipsBox.querySelectorAll('.dr-size-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedSize = btn.dataset.sz;
        chipsBox.querySelectorAll('.dr-size-btn').forEach(b => b.classList.toggle('is-active', b.dataset.sz === selectedSize));
      });
    });

    document.getElementById('sf-success-box').style.display = 'none';
    document.getElementById('shop-babcock-form').style.display = 'flex';

    updateDrawerPricing();
    loadProductReviews(item.id);
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
  }

  function updateDrawerPricing() {
    if (!selectedProduct) return;
    const isRent = selectedBookingMode === 'rent';
    document.getElementById('dr-btn-rent').classList.toggle('is-active', isRent);
    document.getElementById('dr-btn-buy').classList.toggle('is-active', !isRent);

    const base = isRent ? selectedProduct.rentPrice : selectedProduct.buyPrice;
    const dep = isRent ? selectedProduct.deposit : 0;
    const total = base + dep;

    document.getElementById('dr-price-label').textContent = isRent ? 'Babcock Event Rental Fee' : 'Outright Purchase Price';
    document.getElementById('dr-base-price').textContent = formatNaira(base);
    document.getElementById('dr-deposit-row').style.display = isRent ? 'flex' : 'none';
    document.getElementById('dr-deposit-price').textContent = formatNaira(dep);
    document.getElementById('dr-total-price').textContent = formatNaira(total);

    const datesRow = document.getElementById('sf-dates-row');
    const rentInput = document.getElementById('sf-rent-date');
    const returnInput = document.getElementById('sf-return-date');
    const refundBox = document.getElementById('sf-refund-bank-box');
    const termsBox = document.getElementById('sf-terms-box');
    const termsCheck = document.getElementById('sf-terms-check');
    const sigBox = document.getElementById('sf-signature-box');
    const idBox = document.getElementById('sf-student-id-box');
    const idInput = document.getElementById('sf-student-id');
    const formHead = document.getElementById('sf-form-heading');

    if (isRent) {
      datesRow.style.display = 'grid';
      if (refundBox) refundBox.style.display = 'flex';
      if (termsBox) termsBox.style.display = 'block';
      if (sigBox) sigBox.style.display = 'block';
      if (idBox) idBox.style.display = 'block';
      rentInput.required = true;
      returnInput.required = true;
      if (termsCheck) termsCheck.required = true;
      if (idInput) idInput.required = true;
      formHead.textContent = 'STEP 2: MARIO COLLECTIONS × BABCOCK INVESTMENT GROUP RENTAL AGREEMENT';
    } else {
      datesRow.style.display = 'none';
      if (refundBox) refundBox.style.display = 'none';
      if (termsBox) termsBox.style.display = 'none';
      if (sigBox) sigBox.style.display = 'none';
      if (idBox) idBox.style.display = 'none';
      rentInput.required = false;
      returnInput.required = false;
      if (termsCheck) termsCheck.required = false;
      if (idInput) idInput.required = false;
      formHead.textContent = 'STEP 2: BABCOCK PURCHASE DELIVERY & RECEIPT FORM';
    }
  }

  // Live Preview for Babcock Student ID Card Photo
  document.getElementById('sf-student-id')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const preview = document.getElementById('sf-student-id-preview');
    if (!preview) return;
    if (!file) {
      preview.style.display = 'none';
      preview.src = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      preview.src = ev.target.result;
      preview.style.display = 'block';
    };
    reader.readAsDataURL(file);
  });

  // Auto-calculate Expected Return Date = Date of Use + 3 Days (Term #1)
  document.getElementById('sf-rent-date')?.addEventListener('change', (e) => {
    const val = e.target.value;
    const retInput = document.getElementById('sf-return-date');
    if (!val || !retInput) return;
    const d = new Date(val + 'T00:00:00');
    d.setDate(d.getDate() + 3);
    retInput.value = d.toISOString().slice(0, 10);
  });

  // Interactive HTML5 Signature Pad (Mouse & Touch)
  const sigCanvas = document.getElementById('sf-sig-canvas');
  const sigCtx = sigCanvas?.getContext('2d');
  let isDrawingSig = false;
  let hasDrawnSig = false;

  if (sigCanvas && sigCtx) {
    sigCtx.strokeStyle = '#1e3a8a';
    sigCtx.lineWidth = 2.2;
    sigCtx.lineCap = 'round';
    sigCtx.lineJoin = 'round';

    const getPos = (e) => {
      const rect = sigCanvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (sigCanvas.width / rect.width),
        y: (e.clientY - rect.top) * (sigCanvas.height / rect.height)
      };
    };

    sigCanvas.addEventListener('pointerdown', (e) => {
      isDrawingSig = true;
      hasDrawnSig = true;
      sigCanvas.setPointerCapture(e.pointerId);
      const p = getPos(e);
      sigCtx.beginPath();
      sigCtx.moveTo(p.x, p.y);
    });

    sigCanvas.addEventListener('pointermove', (e) => {
      if (!isDrawingSig) return;
      const p = getPos(e);
      sigCtx.lineTo(p.x, p.y);
      sigCtx.stroke();
    });

    const endDraw = () => { isDrawingSig = false; };
    sigCanvas.addEventListener('pointerup', endDraw);
    sigCanvas.addEventListener('pointercancel', endDraw);

    document.getElementById('btn-clear-sig')?.addEventListener('click', () => {
      sigCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
      hasDrawnSig = false;
    });
  }

  document.getElementById('dr-btn-rent')?.addEventListener('click', () => {
    selectedBookingMode = 'rent';
    updateDrawerPricing();
  });

  document.getElementById('dr-btn-buy')?.addEventListener('click', () => {
    selectedBookingMode = 'buy';
    updateDrawerPricing();
  });

  function closeDrawer() {
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
  }

  document.getElementById('btn-close-drawer')?.addEventListener('click', closeDrawer);
  document.getElementById('drawer-backdrop')?.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  document.getElementById('shop-copy-acct')?.addEventListener('click', (e) => {
    navigator.clipboard?.writeText('1426460511').catch(() => {});
    e.currentTarget.textContent = '✓ COPIED';
    setTimeout(() => { e.currentTarget.textContent = 'COPY ACCT'; }, 2000);
  });

  // Submit Review
  document.getElementById('dr-review-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;
    const btn = document.getElementById('rv-submit-btn');
    btn.disabled = true;
    btn.textContent = 'POSTING...';

    await fetch(`/api/products/${encodeURIComponent(selectedProduct.id)}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reviewerName: document.getElementById('rv-name').value.trim(),
        rating: parseInt(document.getElementById('rv-rating').value, 10),
        verifiedHall: document.getElementById('rv-hall').value.trim() || 'Babcock Student',
        comment: document.getElementById('rv-comment').value.trim()
      })
    });

    document.getElementById('dr-review-form').reset();
    btn.disabled = false;
    btn.textContent = 'POST REVIEW';
    await loadProductReviews(selectedProduct.id);
    await loadProducts();
  });

  // Submit Order
  document.getElementById('shop-babcock-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;

    const btn = document.getElementById('sf-submit-btn');
    btn.disabled = true;
    btn.textContent = 'LOGGING BOOKING...';

    const name = document.getElementById('sf-name').value.trim();
    const course = document.getElementById('sf-course').value.trim();
    const department = document.getElementById('sf-dept').value.trim();
    const matricNumber = document.getElementById('sf-matric').value.trim();
    const email = document.getElementById('sf-email')?.value.trim() || '';
    const phone = document.getElementById('sf-phone').value.trim();
    const hall = document.getElementById('sf-hall').value;
    const room = document.getElementById('sf-room').value.trim();
    const isRent = selectedBookingMode === 'rent';
    const rentDate = isRent ? document.getElementById('sf-rent-date').value : 'Outright Purchase';
    const returnDate = isRent ? document.getElementById('sf-return-date').value : 'N/A';
    const refundBankName = isRent ? (document.getElementById('sf-refund-bank')?.value.trim() || '') : '';
    const refundAccountNumber = isRent ? (document.getElementById('sf-refund-acct')?.value.trim() || '') : '';
    const refundAccountName = isRent ? (document.getElementById('sf-refund-name')?.value.trim() || '') : '';
    const termsAccepted = isRent ? Boolean(document.getElementById('sf-terms-check')?.checked) : true;
    const customerSignature = (isRent && hasDrawnSig && sigCanvas) ? sigCanvas.toDataURL('image/png') : '';
    const studentIdFile = document.getElementById('sf-student-id')?.files?.[0];
    const receiptFile = document.getElementById('sf-receipt').files?.[0];

    async function uploadFileToApi(file) {
      if (!file) return '';
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.readAsDataURL(file);
      });
      const upRes = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataUrl })
      });
      if (upRes.ok) {
        const upJson = await upRes.json();
        return upJson.url || '';
      }
      return '';
    }

    const [studentIdUrl, receiptUrl] = await Promise.all([
      uploadFileToApi(studentIdFile),
      uploadFileToApi(receiptFile)
    ]);

    const amountPaid = isRent ? selectedProduct.rentPrice : selectedProduct.buyPrice;
    const cautionFeePaid = isRent ? selectedProduct.deposit : 0;
    const total = amountPaid + cautionFeePaid;

    const orderRes = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: name, course, department, matricNumber,
        email, phone, hall, room,
        dateOfRental: new Date().toISOString().slice(0, 10),
        rentDate, returnDate,
        outfit: `${selectedProduct.title} (${selectedSize})`,
        productId: selectedProduct.id,
        mode: selectedBookingMode,
        amountPaid, cautionFeePaid, total,
        refundBankName, refundAccountNumber, refundAccountName,
        termsAccepted, customerSignature,
        studentIdUrl,
        receiptUrl
      })
    });

    const createdOrder = await orderRes.json();
    const waMsg = encodeURIComponent(
      `👑 MARIO COLLECTIONS × BABCOCK INVESTMENT GROUP\n` +
      `🆔 CONTRACT / RECEIPT: #${createdOrder.id}\n` +
      `👤 STUDENT: ${name} (${matricNumber})\n` +
      `🎓 DEPT: ${course} / ${department}\n` +
      `📍 HALL: ${hall}, Rm ${room}\n` +
      `👔 OUTFIT: ${selectedProduct.title} (${selectedSize})\n` +
      `📅 USE DATE: ${rentDate}${isRent ? ' ➔ RETURN: ' + returnDate : ''}\n` +
      `💵 PAID: ${formatNaira(amountPaid)}${isRent ? ' + Caution Fee ' + formatNaira(cautionFeePaid) : ''}\n` +
      `✅ Terms Signed Digitally & Receipt Logged.`
    );

    document.getElementById('shop-babcock-form').style.display = 'none';
    const box = document.getElementById('sf-success-box');
    box.style.display = 'block';
    box.innerHTML = `
      <div style="color:#16a34a; font-size:1.6rem; margin-bottom:0.35rem;">✓</div>
      <h3 style="font-family:var(--font-serif); color:#2c0813; margin-bottom:0.35rem;">Booking Saved (#${createdOrder.id})</h3>
      <p style="font-size:0.8rem; color:#474139; margin-bottom:0.9rem;">
        Your order and transfer receipt are now live in <strong>Mario's Admin Portal</strong>.
      </p>
      <div style="display:flex; gap:0.5rem; justify-content:center; flex-wrap:wrap;">
        <a href="https://wa.me/2348000000000?text=${waMsg}" target="_blank" style="background:#16a34a; color:#fff; padding:0.55rem 0.9rem; font-size:0.76rem; font-weight:600; border-radius:3px; text-decoration:none;">Send WhatsApp DM</a>
        <a href="admin.html" style="background:#2c0813; color:#fff; padding:0.55rem 0.9rem; font-size:0.76rem; font-weight:600; border-radius:3px; text-decoration:none;">View in Admin →</a>
      </div>
    `;

    btn.disabled = false;
    btn.textContent = 'SIGN AGREEMENT & SUBMIT BOOKING';
    document.getElementById('shop-babcock-form').reset();
    const idPrev = document.getElementById('sf-student-id-preview');
    if (idPrev) { idPrev.style.display = 'none'; idPrev.src = ''; }
  });

  loadProducts().catch(err => console.error('Shop API load error:', err));
})();
