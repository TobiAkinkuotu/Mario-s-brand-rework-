(() => {
  'use strict';

  const formatNaira = (amt) => `₦${Number(amt || 0).toLocaleString('en-NG')}`;

  let products = [];
  let storeSettings = {
    bankName: 'Access Bank',
    bankAccountNumber: '1426460511',
    bankAccountName: 'Mario Collections',
    whatsappNumber: '2349169092924',
    pickupAddress: 'Babcock University Campus, Ilishan-Remo, Ogun State',
    pickupHours: 'Mon – Fri: 9:00 AM – 6:00 PM • Sun: 12:00 PM – 5:00 PM',
    instagramHandle: '@mariocollections.ng'
  };
  let activeCategory = 'All Products';
  let activeMode = 'all'; // 'all', 'buy_only', 'rent', 'saved'
  let searchQuery = '';
  let selectedProduct = null;
  let selectedBookingMode = 'rent';
  let selectedSize = '';
  let selectedProductBookings = [];
  let isBundleCheckout = false;
  let bag = JSON.parse(localStorage.getItem('mario_shopping_bag') || '[]');
  const likedIds = new Set(JSON.parse(localStorage.getItem('mario_saved_ids') || '[]'));

  function saveLikedIds() {
    localStorage.setItem('mario_saved_ids', JSON.stringify(Array.from(likedIds)));
  }

  function saveBag() {
    localStorage.setItem('mario_shopping_bag', JSON.stringify(bag));
    const el = document.getElementById('bag-count');
    if (el) el.textContent = bag.length;
  }

  async function loadSettings() {
    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        storeSettings = { ...storeSettings, ...(await res.json()) };
        const setTxt = (id, v) => { const e = document.getElementById(id); if (e && v) e.textContent = v; };
        setTxt('shop-bank-name', storeSettings.bankName);
        setTxt('shop-bank-acct-name', storeSettings.bankAccountName);
        setTxt('shop-acct-num', storeSettings.bankAccountNumber);
        setTxt('footer-pickup-address', storeSettings.pickupAddress);
        setTxt('footer-pickup-hours', storeSettings.pickupHours);
        setTxt('footer-ig-handle', `Instagram: ${storeSettings.instagramHandle}`);
        const waLink = document.getElementById('footer-wa-link');
        if (waLink && storeSettings.whatsappNumber) {
          waLink.href = `https://wa.me/${storeSettings.whatsappNumber.replace(/[^0-9]/g, '')}`;
        }
      }
    } catch (_) {}
  }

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
        || (activeMode === 'rent' && (lt === 'both' || lt === 'rent_only'))
        || (activeMode === 'saved' && likedIds.has(p.id));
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
        priceHtml = `${formatNaira(p.rentPrice)} <span class="rent-part">rental (+${formatNaira(p.deposit)} refundable caution fee)</span>`;
      } else {
        priceHtml = `${formatNaira(p.buyPrice)} <span class="rent-part">or rent ${formatNaira(p.rentPrice)} (+${formatNaira(p.deposit)} caution fee)</span>`;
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
        saveLikedIds();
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

  async function loadProductBookings(productId) {
    selectedProductBookings = [];
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(productId)}/bookings`);
      if (res.ok) {
        const data = await res.json();
        selectedProductBookings = data.bookings || [];
      }
    } catch (_) {}
    checkRentalDateConflict();
  }

  function checkRentalDateConflict() {
    const alertEl = document.getElementById('sf-date-conflict-alert');
    const submitBtn = document.getElementById('sf-submit-btn');
    if (!alertEl || !selectedProduct) return false;
    if (selectedBookingMode !== 'rent' || isBundleCheckout) {
      alertEl.style.display = 'none';
      return false;
    }
    const rentVal = document.getElementById('sf-rent-date')?.value;
    const retVal = document.getElementById('sf-return-date')?.value;
    if (!rentVal || !retVal) {
      alertEl.style.display = 'none';
      return false;
    }
    const overlaps = selectedProductBookings.filter(b => rentVal <= b.returnDate && b.rentDate <= retVal);
    if (overlaps.length >= Math.max(1, selectedProduct.qty || 1)) {
      alertEl.textContent = `⚠️ Already booked for ${overlaps[0].rentDate} to ${overlaps[0].returnDate}. Please choose a different Date of Use.`;
      alertEl.style.display = 'block';
      if (submitBtn) submitBtn.disabled = true;
      return true;
    }
    alertEl.style.display = 'none';
    if (submitBtn && selectedProduct.inStock && selectedProduct.qty > 0) submitBtn.disabled = false;
    return false;
  }

  function openBookingDrawer(item, bundleMode = false) {
    isBundleCheckout = bundleMode;
    selectedProduct = item;
    const lt = item.listingType || 'both';
    selectedBookingMode = bundleMode
      ? (bag.some(b => b.mode === 'rent') ? 'rent' : 'buy')
      : (lt === 'buy_only' ? 'buy' : 'rent');

    const sizes = (item.sizes && item.sizes.length) ? item.sizes : ['One Size'];
    selectedSize = sizes[0];

    document.getElementById('dr-category').textContent = bundleMode ? 'MULTI-ITEM BAG' : item.category;
    document.getElementById('dr-title').textContent = bundleMode ? `Bag Checkout (${bag.length} items)` : item.title;
    document.getElementById('dr-image').src = item.image;
    document.getElementById('dr-desc').textContent = bundleMode
      ? 'Review your bundled outfits below and transfer the combined total in one bank transfer.'
      : (item.desc || '');

    const bundleBanner = document.getElementById('dr-bundle-banner');
    const bundleList = document.getElementById('dr-bundle-items-list');
    if (bundleBanner && bundleList) {
      if (bundleMode && bag.length > 0) {
        bundleBanner.style.display = 'block';
        bundleList.innerHTML = bag.map(b =>
          `<div>• <strong>${b.title}</strong> (${b.size}) — ${b.mode === 'rent' ? `Rent ${formatNaira(b.rentPrice)} + Caution ${formatNaira(b.deposit)}` : `Buy ${formatNaira(b.buyPrice)}`}</div>`
        ).join('');
      } else {
        bundleBanner.style.display = 'none';
      }
    }

    const outBanner = document.getElementById('dr-out-of-stock-banner');
    const isOut = !bundleMode && (!item.inStock || (item.qty || 0) <= 0);
    if (outBanner) outBanner.style.display = isOut ? 'block' : 'none';
    const submitBtn = document.getElementById('sf-submit-btn');
    const addBagBtn = document.getElementById('btn-add-to-bag');
    if (submitBtn) {
      submitBtn.disabled = isOut;
      submitBtn.textContent = isOut ? 'CURRENTLY OUT OF STOCK' : 'SIGN AGREEMENT & SUBMIT BOOKING';
    }
    if (addBagBtn) {
      addBagBtn.disabled = isOut;
      addBagBtn.style.display = bundleMode ? 'none' : 'inline-block';
    }
    const bagFb = document.getElementById('dr-bag-feedback');
    if (bagFb) bagFb.style.display = 'none';

    const pill = document.getElementById('dr-disclosure-pill');
    const modeSwitch = document.getElementById('dr-mode-switch');
    if (bundleMode) {
      pill.textContent = `BUNDLE CHECKOUT (${bag.length} ITEMS)`;
      pill.style.background = '#2c0813';
      modeSwitch.style.display = 'none';
    } else if (lt === 'buy_only') {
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
    document.getElementById('shop-babcock-form').style.display = isOut ? 'none' : 'flex';

    updateDrawerPricing();
    if (!bundleMode) {
      loadProductReviews(item.id);
      loadProductBookings(item.id);
    }
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
  }

  function updateDrawerPricing() {
    if (!selectedProduct) return;
    const isRent = selectedBookingMode === 'rent';
    document.getElementById('dr-btn-rent').classList.toggle('is-active', isRent);
    document.getElementById('dr-btn-buy').classList.toggle('is-active', !isRent);

    let base = 0;
    let dep = 0;
    if (isBundleCheckout && bag.length > 0) {
      base = bag.reduce((s, b) => s + (b.mode === 'rent' ? b.rentPrice : b.buyPrice), 0);
      dep = bag.reduce((s, b) => s + (b.mode === 'rent' ? b.deposit : 0), 0);
    } else {
      base = isRent ? selectedProduct.rentPrice : selectedProduct.buyPrice;
      dep = isRent ? selectedProduct.deposit : 0;
    }
    const total = base + dep;

    document.getElementById('dr-price-label').textContent = isBundleCheckout
      ? `Bundle Subtotal (${bag.length} items)`
      : (isRent ? 'Babcock Event Rental Fee' : 'Outright Purchase Price');
    document.getElementById('dr-base-price').textContent = formatNaira(base);
    document.getElementById('dr-deposit-row').style.display = dep > 0 ? 'flex' : 'none';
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
    const academicRow = document.getElementById('sf-academic-row');
    const courseInput = document.getElementById('sf-course');
    const deptInput = document.getElementById('sf-dept');
    const matricInput = document.getElementById('sf-matric');
    const formHead = document.getElementById('sf-form-heading');

    if (isRent) {
      datesRow.style.display = 'grid';
      if (refundBox) refundBox.style.display = 'flex';
      if (termsBox) termsBox.style.display = 'block';
      if (sigBox) sigBox.style.display = 'block';
      if (idBox) idBox.style.display = 'block';
      if (academicRow) academicRow.style.display = 'grid';
      rentInput.required = true;
      returnInput.required = true;
      if (termsCheck) termsCheck.required = true;
      if (idInput) idInput.required = true;
      if (courseInput) courseInput.required = true;
      if (deptInput) deptInput.required = true;
      if (matricInput) matricInput.required = true;
      formHead.textContent = 'STEP 2: MARIO COLLECTIONS × BABCOCK INVESTMENT GROUP RENTAL AGREEMENT';
    } else {
      datesRow.style.display = 'none';
      if (refundBox) refundBox.style.display = 'none';
      if (termsBox) termsBox.style.display = 'none';
      if (sigBox) sigBox.style.display = 'none';
      if (idBox) idBox.style.display = 'none';
      if (academicRow) academicRow.style.display = 'none';
      rentInput.required = false;
      returnInput.required = false;
      if (termsCheck) termsCheck.required = false;
      if (idInput) idInput.required = false;
      if (courseInput) courseInput.required = false;
      if (deptInput) deptInput.required = false;
      if (matricInput) matricInput.required = false;
      formHead.textContent = 'STEP 2: BABCOCK PURCHASE DELIVERY & RECEIPT FORM';
    }
    checkRentalDateConflict();
  }

  // Lazy-load Tesseract.js for On-Device Babcock Student ID OCR
  let tesseractReady = null;
  let compressedStudentIdDataUrl = '';
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractReady) return tesseractReady;
    tesseractReady = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error('OCR library unavailable'));
      document.head.appendChild(s);
    });
    return tesseractReady;
  }

  function processIdImage(file) {
    return new Promise((resolve, reject) => {
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          // 1. Clean compressed JPEG for crisp preview & fast Vercel upload (<300KB)
          const maxW = 1200;
          const scale = img.naturalWidth > maxW ? (maxW / img.naturalWidth) : 1;
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const cPreview = document.createElement('canvas');
          cPreview.width = w;
          cPreview.height = h;
          const ctxP = cPreview.getContext('2d');
          ctxP.fillStyle = '#ffffff';
          ctxP.fillRect(0, 0, w, h);
          ctxP.drawImage(img, 0, 0, w, h);
          const previewDataUrl = cPreview.toDataURL('image/jpeg', 0.86);

          // 2. High-contrast grayscale canvas for much sharper Tesseract OCR
          const ocrScale = img.naturalWidth < 900 ? Math.min(2, 1200 / Math.max(1, img.naturalWidth)) : scale;
          const ow = Math.max(1, Math.round(img.naturalWidth * ocrScale));
          const oh = Math.max(1, Math.round(img.naturalHeight * ocrScale));
          const cOcr = document.createElement('canvas');
          cOcr.width = ow;
          cOcr.height = oh;
          const ctxO = cOcr.getContext('2d');
          ctxO.fillStyle = '#ffffff';
          ctxO.fillRect(0, 0, ow, oh);
          ctxO.drawImage(img, 0, 0, ow, oh);
          const imgData = ctxO.getImageData(0, 0, ow, oh);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const boosted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
            d[i] = d[i + 1] = d[i + 2] = boosted;
          }
          ctxO.putImageData(imgData, 0, 0);
          const ocrDataUrl = cOcr.toDataURL('image/png');

          URL.revokeObjectURL(objUrl);
          resolve({ previewDataUrl, ocrDataUrl, width: img.naturalWidth, height: img.naturalHeight });
        } catch (err) {
          URL.revokeObjectURL(objUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Unsupported image format — please upload a JPG or PNG photo.'));
      };
      img.src = objUrl;
    });
  }

  function parseBabcockIdText(rawText) {
    const clean = (rawText || '').replace(/\r/g, '\n');
    const lines = clean.split('\n').map(l => l.trim()).filter(Boolean);
    const upper = clean.toUpperCase();

    const isBabcock = upper.includes('BABCOCK') || upper.includes('ILISHAN') || upper.includes('MATRIC');
    const matricMatch = clean.match(/\b(1[5-9]|2[0-9])\s*[\/\\|]\s*(\d{3,5})\b/);
    const matric = matricMatch ? `${matricMatch[1]}/${matricMatch[2]}` : '';

    let course = '';
    let dept = '';
    let name = '';

    for (const line of lines) {
      const mName = line.match(/^(?:FULL\s*)?NAME\s*[:\-]\s*(.+)$/i);
      if (mName && !name) name = mName[1].replace(/[^A-Za-z\s,'-]/g, '').trim();

      const mCourse = line.match(/^(?:COURSE|PROGRAM(?:ME)?|DEGREE)\s*[:\-]\s*(.+)$/i);
      if (mCourse && !course) course = mCourse[1].replace(/[^A-Za-z\s&'.-]/g, '').trim();

      const mDept = line.match(/^(?:DEPT\.?|DEPARTMENT)\s*[:\-]\s*(.+)$/i);
      if (mDept && !dept) dept = mDept[1].replace(/[^A-Za-z\s&'.-]/g, '').trim();
    }

    const knownCourses = [
      'Computer Science', 'Software Engineering', 'Information Technology', 'Cyber Security',
      'Business Administration', 'Accounting', 'Economics', 'Finance', 'Marketing',
      'Mass Communication', 'Law', 'Medicine', 'Nursing', 'Public Health', 'Biochemistry',
      'Microbiology', 'Political Science', 'International Law', 'Anatomy', 'Physiology'
    ];
    if (!course) {
      const hit = knownCourses.find(c => upper.includes(c.toUpperCase()));
      if (hit) course = hit;
    }
    if (!dept && course) dept = course;

    if (!name) {
      const ignoreRe = /BABCOCK|UNIVERSITY|STUDENT|IDENTITY|CARD|ILISHAN|REMO|OGUN|MATRIC|DEPT|DEPARTMENT|COURSE|SCHOOL|FACULTY|VALID|EXPIR|SIGN|BLOOD|GROUP|SESSION/i;
      const cand = lines.find(l => /^[A-Za-z][A-Za-z\s,'-]{4,45}$/.test(l) && l.split(/\s+/).length >= 2 && l.split(/\s+/).length <= 4 && !ignoreRe.test(l));
      if (cand) {
        name = cand.replace(/,/g, '').split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
      }
    }

    return { isBabcock, matric, name, course, dept };
  }

  function highlightAutofilled(el, value) {
    if (!el || !value) return false;
    el.value = value;
    el.style.background = '#f0fdf4';
    el.style.borderColor = '#16a34a';
    setTimeout(() => {
      el.style.background = '';
      el.style.borderColor = '';
    }, 3000);
    return true;
  }

  function resetStudentIdUI() {
    compressedStudentIdDataUrl = '';
    const inp = document.getElementById('sf-student-id');
    const wrap = document.getElementById('sf-student-id-preview-wrap');
    const preview = document.getElementById('sf-student-id-preview');
    const statusEl = document.getElementById('sf-id-scan-status');
    if (inp) inp.value = '';
    if (wrap) wrap.style.display = 'none';
    if (preview) preview.src = '';
    if (statusEl) statusEl.style.display = 'none';
  }

  document.getElementById('btn-clear-student-id')?.addEventListener('click', resetStudentIdUI);

  // Live Preview + Automatic OCR Scan for Babcock Student ID Card Photo
  document.getElementById('sf-student-id')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const wrap = document.getElementById('sf-student-id-preview-wrap');
    const preview = document.getElementById('sf-student-id-preview');
    const metaEl = document.getElementById('sf-student-id-meta');
    const statusEl = document.getElementById('sf-id-scan-status');
    if (!preview) return;
    if (!file) {
      resetStudentIdUI();
      return;
    }

    // 1. Show instant preview right away
    let ocrTarget = '';
    try {
      const processed = await processIdImage(file);
      compressedStudentIdDataUrl = processed.previewDataUrl;
      ocrTarget = processed.ocrDataUrl;
      preview.src = processed.previewDataUrl;
      if (wrap) wrap.style.display = 'block';
      if (metaEl) metaEl.textContent = `${file.name} (${processed.width}×${processed.height})`;
    } catch (imgErr) {
      // Fallback for non-canvas-decodable format (e.g. HEIC)
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.background = '#fef2f2';
        statusEl.style.color = '#991b1b';
        statusEl.textContent = '⚠️ Could not preview this format (e.g. HEIC). Please upload a JPG or PNG photo of your Student ID.';
      }
      return;
    }

    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#eff6ff';
      statusEl.style.color = '#1d4ed8';
      statusEl.textContent = '🔍 Loading ID scanner & reading Babcock Student ID...';
    }

    try {
      const Tesseract = await loadTesseract();
      const result = await Tesseract.recognize(ocrTarget, 'eng', {
        logger: (m) => {
          if (statusEl && m.status === 'recognizing text' && typeof m.progress === 'number') {
            statusEl.textContent = `🔍 Scanning Student ID Card... ${Math.round(m.progress * 100)}%`;
          }
        }
      });

      const parsed = parseBabcockIdText(result?.data?.text || '');
      const filled = [];
      if (highlightAutofilled(document.getElementById('sf-name'), parsed.name)) filled.push('Name');
      if (highlightAutofilled(document.getElementById('sf-matric'), parsed.matric)) filled.push('Matric No.');
      if (highlightAutofilled(document.getElementById('sf-course'), parsed.course)) filled.push('Course');
      if (highlightAutofilled(document.getElementById('sf-dept'), parsed.dept)) filled.push('Department');

      if (statusEl) {
        if (filled.length > 0) {
          statusEl.style.background = '#dcfce7';
          statusEl.style.color = '#166534';
          statusEl.textContent = `✓ ${parsed.isBabcock ? 'Babcock ID Verified' : 'ID Scanned'} — Auto-filled: ${filled.join(', ')}. Review below.`;
        } else {
          statusEl.style.background = '#fef3c7';
          statusEl.style.color = '#92400e';
          statusEl.textContent = '🪪 ID Photo Attached for Mario\'s verification — text was faint, please confirm details below.';
        }
      }
    } catch (_) {
      if (statusEl) {
        statusEl.style.background = '#fef3c7';
        statusEl.style.color = '#92400e';
        statusEl.textContent = '🪪 ID Photo Attached for Mario\'s verification — please fill in your details below.';
      }
    }
  });

  // Auto-calculate Expected Return Date = Date of Use + 3 Days (Timezone-safe local math)
  function syncExpectedReturnDate() {
    const rentEl = document.getElementById('sf-rent-date');
    const retEl = document.getElementById('sf-return-date');
    const hintEl = document.getElementById('sf-return-hint');
    if (!rentEl || !retEl) return;
    const val = rentEl.value;
    if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      retEl.value = '';
      if (hintEl) hintEl.style.display = 'none';
      return;
    }
    const [y, m, day] = val.split('-').map(Number);
    const due = new Date(y, m - 1, day + 3);
    const yyyy = due.getFullYear();
    const mm = String(due.getMonth() + 1).padStart(2, '0');
    const dd = String(due.getDate()).padStart(2, '0');
    retEl.value = `${yyyy}-${mm}-${dd}`;

    if (hintEl) {
      const pretty = due.toLocaleDateString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      hintEl.textContent = `📅 Auto-calculated: Return by ${pretty} (3 days after Date of Use)`;
      hintEl.style.display = 'block';
    }
    checkRentalDateConflict();
  }

  const rentDateInputEl = document.getElementById('sf-rent-date');
  if (rentDateInputEl) {
    const nowLocal = new Date();
    const minStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
    rentDateInputEl.min = minStr;
    rentDateInputEl.addEventListener('input', syncExpectedReturnDate);
    rentDateInputEl.addEventListener('change', syncExpectedReturnDate);
  }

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
    navigator.clipboard?.writeText(storeSettings.bankAccountNumber || '1426460511').catch(() => {});
    e.currentTarget.textContent = '✓ COPIED';
    setTimeout(() => { e.currentTarget.textContent = 'COPY ACCT'; }, 2000);
  });

  // Shopping Bag Actions
  document.getElementById('btn-add-to-bag')?.addEventListener('click', () => {
    if (!selectedProduct || !selectedProduct.inStock || (selectedProduct.qty || 0) <= 0) return;
    bag.push({
      productId: selectedProduct.id,
      title: selectedProduct.title,
      image: selectedProduct.image,
      size: selectedSize,
      mode: selectedBookingMode,
      buyPrice: selectedProduct.buyPrice,
      rentPrice: selectedProduct.rentPrice,
      deposit: selectedProduct.deposit
    });
    saveBag();
    const fb = document.getElementById('dr-bag-feedback');
    if (fb) {
      fb.style.display = 'inline';
      setTimeout(() => { fb.style.display = 'none'; }, 2200);
    }
  });

  document.getElementById('btn-clear-bundle-mode')?.addEventListener('click', () => {
    if (selectedProduct) openBookingDrawer(selectedProduct, false);
  });

  const bagModal = document.getElementById('bag-modal');
  function renderBagModal() {
    const listEl = document.getElementById('bag-items-list');
    const summaryEl = document.getElementById('bag-summary-box');
    const checkoutBtn = document.getElementById('btn-bag-checkout');
    if (!listEl) return;
    if (bag.length === 0) {
      listEl.innerHTML = `<p style="text-align:center; color:#756e64; font-size:0.82rem; padding:1.5rem 0;">Your bag is empty. Tap any outfit and click <strong>+ Add to Bag</strong> to bundle multiple pieces.</p>`;
      if (summaryEl) summaryEl.style.display = 'none';
      if (checkoutBtn) checkoutBtn.style.display = 'none';
      return;
    }
    const sub = bag.reduce((s, b) => s + (b.mode === 'rent' ? b.rentPrice : b.buyPrice), 0);
    const caut = bag.reduce((s, b) => s + (b.mode === 'rent' ? b.deposit : 0), 0);
    listEl.innerHTML = bag.map((b, i) => `
      <div style="display:flex; gap:0.75rem; align-items:center; background:#fff; border:1px solid #dfd7c5; padding:0.65rem; border-radius:4px;">
        <img src="${b.image}" alt="${b.title}" style="width:52px; height:64px; object-fit:cover; border-radius:3px;">
        <div style="flex:1; font-size:0.78rem;">
          <strong style="color:#2c0813; display:block;">${b.title}</strong>
          <span style="color:#756e64;">${b.size} • ${b.mode === 'rent' ? `Rent ${formatNaira(b.rentPrice)} (+${formatNaira(b.deposit)} caution)` : `Buy ${formatNaira(b.buyPrice)}`}</span>
        </div>
        <button type="button" class="btn-remove-bag" data-idx="${i}" style="color:#991b1b; font-size:0.78rem; font-weight:700; padding:0.25rem 0.5rem;">✕</button>
      </div>
    `).join('');
    document.getElementById('bag-subtotal').textContent = formatNaira(sub);
    document.getElementById('bag-caution').textContent = formatNaira(caut);
    document.getElementById('bag-total').textContent = formatNaira(sub + caut);
    if (summaryEl) summaryEl.style.display = 'block';
    if (checkoutBtn) checkoutBtn.style.display = 'block';
    listEl.querySelectorAll('.btn-remove-bag').forEach(btn => {
      btn.addEventListener('click', (e) => {
        bag.splice(parseInt(e.currentTarget.dataset.idx, 10), 1);
        saveBag();
        renderBagModal();
      });
    });
  }

  document.getElementById('btn-open-bag')?.addEventListener('click', () => {
    renderBagModal();
    bagModal?.classList.add('is-open');
  });
  document.getElementById('btn-close-bag')?.addEventListener('click', () => bagModal?.classList.remove('is-open'));
  document.getElementById('bag-backdrop')?.addEventListener('click', () => bagModal?.classList.remove('is-open'));
  document.getElementById('btn-bag-checkout')?.addEventListener('click', () => {
    if (bag.length === 0) return;
    bagModal?.classList.remove('is-open');
    const firstProd = products.find(p => p.id === bag[0].productId) || bag[0];
    openBookingDrawer(firstProd, true);
  });

  // Track My Order / Receipt Modal
  const trackerModal = document.getElementById('tracker-modal');
  function openTracker() {
    trackerModal?.classList.add('is-open');
  }
  document.getElementById('btn-open-tracker')?.addEventListener('click', openTracker);
  document.getElementById('footer-open-tracker')?.addEventListener('click', openTracker);
  document.getElementById('btn-close-tracker')?.addEventListener('click', () => trackerModal?.classList.remove('is-open'));
  document.getElementById('tracker-backdrop')?.addEventListener('click', () => trackerModal?.classList.remove('is-open'));

  document.getElementById('tracker-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = document.getElementById('tracker-query').value.trim();
    const resEl = document.getElementById('tracker-results');
    resEl.innerHTML = `<p style="text-align:center; color:#756e64;">Searching orders...</p>`;
    try {
      const r = await fetch(`/api/orders/track?q=${encodeURIComponent(q)}`);
      const data = await r.json();
      if (!r.ok) {
        resEl.innerHTML = `<p style="color:#991b1b;">${data.error || 'Search failed.'}</p>`;
        return;
      }
      if (!data.length) {
        resEl.innerHTML = `<p style="text-align:center; color:#756e64; padding:0.75rem;">No order found matching <strong>${q}</strong>. Double-check your Order ID (e.g. MC-BU-1042) or Matric Number.</p>`;
        return;
      }
      resEl.innerHTML = data.map(o => {
        const isBuy = o.mode === 'buy';
        const step = o.status === 'Returned' ? 3 : (o.status === 'Approved / Dispatched' || o.managerSigned) ? 2 : 1;

        const stepNode = (num, label) => {
          const done = step > num || (step === 3 && num === 3);
          const active = step === num && step < 3;
          const bg = done ? '#166534' : active ? '#2c0813' : '#e5ddce';
          const fg = (done || active) ? '#fff' : '#756e64';
          return `
            <div style="flex:1; display:flex; flex-direction:column; align-items:center; text-align:center; gap:0.25rem;">
              <div style="width:24px; height:24px; border-radius:50%; background:${bg}; color:${fg}; font-size:0.72rem; font-weight:700; display:flex; align-items:center; justify-content:center;">${done ? '✓' : num}</div>
              <span style="font-size:0.68rem; font-weight:${(done || active) ? '700' : '500'}; color:${(done || active) ? '#2c0813' : '#756e64'};">${label}</span>
            </div>
          `;
        };

        const cautionBg = o.cautionStatus === 'Refunded' ? '#dcfce7' : (o.cautionStatus || '').startsWith('Forfeited') ? '#fee2e2' : '#fef3c7';
        const cautionFg = o.cautionStatus === 'Refunded' ? '#166534' : (o.cautionStatus || '').startsWith('Forfeited') ? '#991b1b' : '#92400e';

        let nextHint = 'Mario is verifying your bank transfer. Check back shortly for counter-signature.';
        if (step === 2) nextHint = isBuy
          ? 'Payment verified & counter-signed! Ready for campus delivery or pickup.'
          : `Verified & counter-signed! Return by ${o.returnDate} to receive your ${formatNaira(o.cautionFeePaid)} caution fee refund within 24hrs.`;
        if (step === 3) nextHint = o.cautionStatus === 'Refunded'
          ? `All done! Outfit returned and your ${formatNaira(o.cautionFeePaid)} caution fee has been refunded.`
          : `Outfit returned. Caution Fee status: ${o.cautionStatus || 'Held (under inspection)'}.`;

        return `
          <div style="background:#fff; border:1px solid #dfd7c5; border-radius:6px; padding:1rem 1.1rem; box-shadow:0 4px 12px rgba(44,8,19,0.04);">
            <!-- Primary Hierarchy: Outfit & Order ID -->
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.85rem;">
              <div>
                <span style="font-size:0.68rem; font-weight:700; letter-spacing:0.06em; color:#756e64; text-transform:uppercase;">ORDER #${o.id}</span>
                <h3 style="font-family:var(--font-serif); font-size:1.05rem; color:#2c0813; margin:0.1rem 0 0;">${o.outfit}</h3>
              </div>
              <span style="font-size:0.7rem; font-weight:700; padding:0.25rem 0.6rem; border-radius:99px; white-space:nowrap; background:${step === 3 ? '#dcfce7' : step === 2 ? '#dbeafe' : '#fef3c7'}; color:${step === 3 ? '#166534' : step === 2 ? '#1e40af' : '#92400e'};">${o.status}</span>
            </div>

            <!-- Visual 3-Step Progress Stepper (Instant Comprehension) -->
            <div style="display:flex; align-items:flex-start; justify-content:space-between; background:#faf5ea; border:1px solid #ebe3d3; border-radius:5px; padding:0.65rem 0.4rem; margin-bottom:0.85rem;">
              ${stepNode(1, 'Payment Logged')}
              ${stepNode(2, isBuy ? 'Confirmed' : 'Signed & Out')}
              ${stepNode(3, isBuy ? 'Delivered' : 'Returned')}
            </div>

            <!-- Secondary Hierarchy: Only 2 Key Facts at a Glance -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.6rem; margin-bottom:0.75rem;">
              <div style="background:#fafafa; border:1px solid #f0ece3; border-radius:4px; padding:0.55rem 0.7rem;">
                <span style="display:block; font-size:0.64rem; font-weight:700; color:#756e64; letter-spacing:0.04em;">${isBuy ? 'TOTAL PAID' : 'RENTAL DATES'}</span>
                <strong style="font-size:0.8rem; color:#2c0813;">${isBuy ? formatNaira(o.total) : `${o.rentDate} → ${o.returnDate}`}</strong>
              </div>
              <div style="background:#fafafa; border:1px solid #f0ece3; border-radius:4px; padding:0.55rem 0.7rem;">
                <span style="display:block; font-size:0.64rem; font-weight:700; color:#756e64; letter-spacing:0.04em;">${isBuy ? 'VERIFICATION' : 'CAUTION FEE'}</span>
                ${isBuy
                  ? `<strong style="font-size:0.8rem; color:${o.managerSigned ? '#166534' : '#92400e'};">${o.managerSigned ? '✓ Receipt Signed' : 'Pending Review'}</strong>`
                  : `<span style="display:inline-block; margin-top:2px; font-size:0.74rem; font-weight:700; padding:0.12rem 0.45rem; border-radius:99px; background:${cautionBg}; color:${cautionFg};">${formatNaira(o.cautionFeePaid)} • ${o.cautionStatus || 'Held'}</span>`
                }
              </div>
            </div>

            <!-- Clear Next-Step Guidance -->
            <div style="font-size:0.75rem; color:#474139; background:#faf5ea; border-left:3px solid #2c0813; padding:0.45rem 0.65rem; border-radius:2px; margin-bottom:0.6rem;">
              ${nextHint}
            </div>

            <!-- Progressive Disclosure: Full Receipt Details -->
            <details style="font-size:0.75rem; color:#6b7280; border-top:1px solid #f0ece3; padding-top:0.5rem;">
              <summary style="cursor:pointer; font-weight:600; color:#2c0813; list-style:none;">View full receipt details ▾</summary>
              <div style="margin-top:0.5rem; display:grid; grid-template-columns:1fr 1fr; gap:0.35rem 0.75rem; color:#374151;">
                <div><strong>Student:</strong> ${o.customerName}</div>
                <div><strong>Matric No:</strong> ${o.matricNumber || '—'}</div>
                <div><strong>Hall &amp; Room:</strong> ${o.hall}, Rm ${o.room}</div>
                <div><strong>Total Paid:</strong> ${formatNaira(o.total)}</div>
                <div><strong>Student ID:</strong> ${o.studentIdAttached ? '🪪 Attached' : '—'}</div>
                <div><strong>Mario Signature:</strong> ${o.managerSigned ? `✓ ${o.managerSignedAt || 'Signed'}` : 'Awaiting'}</div>
              </div>
            </details>
          </div>
        `;
      }).join('');
    } catch (_) {
      resEl.innerHTML = `<p style="color:#991b1b;">Unable to reach server. Please try again.</p>`;
    }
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

    const uploadStudentId = async () => {
      if (compressedStudentIdDataUrl) {
        const upRes = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: studentIdFile?.name || 'student-id.jpg', dataUrl: compressedStudentIdDataUrl })
        });
        if (upRes.ok) {
          const upJson = await upRes.json();
          return upJson.url || compressedStudentIdDataUrl;
        }
        return compressedStudentIdDataUrl;
      }
      return uploadFileToApi(studentIdFile);
    };

    const [studentIdUrl, receiptUrl] = await Promise.all([
      uploadStudentId(),
      uploadFileToApi(receiptFile)
    ]);

    const amountPaid = isBundleCheckout
      ? bag.reduce((s, b) => s + (b.mode === 'rent' ? b.rentPrice : b.buyPrice), 0)
      : (isRent ? selectedProduct.rentPrice : selectedProduct.buyPrice);
    const cautionFeePaid = isBundleCheckout
      ? bag.reduce((s, b) => s + (b.mode === 'rent' ? b.deposit : 0), 0)
      : (isRent ? selectedProduct.deposit : 0);
    const total = amountPaid + cautionFeePaid;
    const customMeasure = (document.getElementById('dr-custom-measure')?.value || '').trim();
    const sizeLabel = customMeasure ? `${selectedSize} • ${customMeasure}` : selectedSize;
    const outfitSummary = isBundleCheckout
      ? bag.map(b => `${b.title} (${b.size})`).join(' + ')
      : `${selectedProduct.title} (${sizeLabel})`;
    const itemsPayload = isBundleCheckout
      ? bag.map(b => ({ productId: b.productId, mode: b.mode }))
      : [{ productId: selectedProduct.id, mode: selectedBookingMode }];

    const orderRes = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: name, course, department, matricNumber,
        email, phone, hall, room,
        dateOfRental: new Date().toISOString().slice(0, 10),
        rentDate, returnDate,
        outfit: outfitSummary,
        productId: selectedProduct.id,
        items: itemsPayload,
        mode: selectedBookingMode,
        amountPaid, cautionFeePaid, total,
        refundBankName, refundAccountNumber, refundAccountName,
        termsAccepted, customerSignature,
        studentIdUrl,
        receiptUrl
      })
    });

    const createdOrder = await orderRes.json();
    if (!orderRes.ok) {
      alert(createdOrder.error || 'Could not submit booking. Please check availability and try again.');
      btn.disabled = false;
      btn.textContent = 'SIGN AGREEMENT & SUBMIT BOOKING';
      return;
    }

    if (isBundleCheckout) {
      bag = [];
      saveBag();
      isBundleCheckout = false;
    }

    const marioWa = (storeSettings.whatsappNumber || '2349169092924').replace(/[^0-9]/g, '');
    const waMsg = encodeURIComponent(
      `👑 MARIO COLLECTIONS × BABCOCK INVESTMENT GROUP\n` +
      `🆔 CONTRACT / RECEIPT: #${createdOrder.id}\n` +
      `👤 STUDENT: ${name} ${matricNumber ? `(${matricNumber})` : ''}\n` +
      `📍 HALL: ${hall}, Rm ${room}\n` +
      `👔 OUTFIT: ${outfitSummary}\n` +
      `📅 USE DATE: ${rentDate}${isRent ? ' ➔ RETURN: ' + returnDate : ''}\n` +
      `💵 PAID: ${formatNaira(amountPaid)}${cautionFeePaid > 0 ? ' + Caution Fee ' + formatNaira(cautionFeePaid) : ''}\n` +
      `✅ Signed Digitally & Receipt Logged.`
    );

    document.getElementById('shop-babcock-form').style.display = 'none';
    const box = document.getElementById('sf-success-box');
    box.style.display = 'block';
    box.innerHTML = `
      <div style="color:#16a34a; font-size:1.6rem; margin-bottom:0.35rem;">✓</div>
      <h3 style="font-family:var(--font-serif); color:#2c0813; margin-bottom:0.35rem;">Booking Saved (#${createdOrder.id})</h3>
      <p style="font-size:0.8rem; color:#474139; margin-bottom:0.9rem;">
        Save your Order ID <strong>#${createdOrder.id}</strong> — you can track confirmation &amp; caution fee status anytime under <strong>Track Order</strong>.
      </p>
      <div style="display:flex; gap:0.5rem; justify-content:center; flex-wrap:wrap;">
        <a href="https://wa.me/${marioWa}?text=${waMsg}" target="_blank" style="background:#16a34a; color:#fff; padding:0.55rem 0.9rem; font-size:0.76rem; font-weight:600; border-radius:3px; text-decoration:none;">💬 Send WhatsApp DM</a>
        <button type="button" id="btn-success-track" style="background:#2c0813; color:#fff; padding:0.55rem 0.9rem; font-size:0.76rem; font-weight:600; border-radius:3px; cursor:pointer;">Track Order Status</button>
      </div>
    `;
    document.getElementById('btn-success-track')?.addEventListener('click', () => {
      closeDrawer();
      document.getElementById('tracker-query').value = createdOrder.id;
      openTracker();
      document.getElementById('tracker-form')?.requestSubmit();
    });

    btn.disabled = false;
    btn.textContent = 'SIGN AGREEMENT & SUBMIT BOOKING';
    document.getElementById('shop-babcock-form').reset();
    resetStudentIdUI();
    loadProducts();
  });

  saveBag();
  loadSettings();
  loadProducts().catch(err => console.error('Shop API load error:', err));

  // ==========================================================================
  // INTERACTIVE SIZE GUIDE, UNIT SWITCHER (IN / CM) & SMART FIT FINDER
  // ==========================================================================
  const sgModal = document.getElementById('size-guide-modal');
  let sgCat = 'suits';
  let sgUnit = 'in';

  const SG_DATA = {
    suits: {
      headers: ['Mario / EU Size', 'Intl', 'Chest', 'Waist', 'Shoulder', 'Sleeve'],
      rows: [
        { label: '46 (S)', intl: 'S', chest: [36, 38], waist: [29, 31], shoulder: [17, 17.5], sleeve: [24, 24.5] },
        { label: '48-50 (M)', intl: 'M', chest: [38, 40], waist: [31, 33], shoulder: [17.5, 18.2], sleeve: [24.5, 25] },
        { label: '50-52 (L)', intl: 'L', chest: [40, 42], waist: [33, 35], shoulder: [18.2, 19], sleeve: [25, 25.8] },
        { label: '52-54 (XL)', intl: 'XL', chest: [42, 45], waist: [35, 38], shoulder: [19, 19.8], sleeve: [25.8, 26.5] },
        { label: '56 (XXL)', intl: 'XXL', chest: [45, 48], waist: [38, 41], shoulder: [19.8, 20.8], sleeve: [26.5, 27.2] }
      ],
      howTo: '• <strong>Chest:</strong> Measure around the fullest part of your chest under the arms, keeping the tape level.<br>• <strong>Waist:</strong> Measure around your natural waistline where your suit trousers sit.<br>• <strong>Between sizes?</strong> Choose the larger size for a comfortable Babcock event fit or add your exact measurements in the Fit Note box.'
    },
    gowns: {
      headers: ['UK Size', 'US', 'Intl', 'Bust', 'Waist', 'Hips'],
      rows: [
        { label: 'UK 6 (XS)', us: '2', intl: 'XS', bust: [31, 32.5], waist: [24, 25.5], hips: [34, 35.5] },
        { label: 'UK 8 (S)', us: '4', intl: 'S', bust: [32.5, 34.5], waist: [25.5, 27.5], hips: [35.5, 37.5] },
        { label: 'UK 10 (M)', us: '6', intl: 'M', bust: [34.5, 36.5], waist: [27.5, 29.5], hips: [37.5, 39.5] },
        { label: 'UK 12 (L)', us: '8', intl: 'L', bust: [36.5, 38.5], waist: [29.5, 31.5], hips: [39.5, 41.5] },
        { label: 'UK 14 (XL)', us: '10', intl: 'XL', bust: [38.5, 41], waist: [31.5, 34], hips: [41.5, 44] },
        { label: 'UK 16 (XXL)', us: '12', intl: 'XXL', bust: [41, 43.5], waist: [34, 36.5], hips: [44, 46.5] }
      ],
      howTo: '• <strong>Bust:</strong> Measure around the fullest part of your bust wearing a well-fitting bra.<br>• <strong>Waist:</strong> Measure around the narrowest part of your natural waist.<br>• <strong>Hips:</strong> Stand with feet together and measure around the fullest part of your hips.'
    },
    shoes: {
      headers: ['EU Size', 'UK', 'US', 'Foot Length'],
      rows: [
        { label: 'EU 40', uk: '6.5', us: '7.5', foot: [9.8, 10.0] },
        { label: 'EU 41', uk: '7.5', us: '8.5', foot: [10.0, 10.2] },
        { label: 'EU 42', uk: '8', us: '9', foot: [10.3, 10.5] },
        { label: 'EU 43', uk: '9', us: '10', foot: [10.6, 10.8] },
        { label: 'EU 44', uk: '9.5', us: '10.5', foot: [10.8, 11.1] },
        { label: 'EU 45', uk: '10.5', us: '11.5', foot: [11.1, 11.4] },
        { label: 'EU 46', uk: '11', us: '12', foot: [11.4, 11.7] }
      ],
      howTo: '• Stand flat on a sheet of paper with your heel against a wall, mark the tip of your longest toe, and measure the distance in inches or centimeters.'
    }
  };

  function fmtRange(pair) {
    if (sgUnit === 'cm') {
      return `${(pair[0] * 2.54).toFixed(0)}–${(pair[1] * 2.54).toFixed(0)} cm`;
    }
    return `${pair[0]}–${pair[1]}"`;
  }

  function renderSizeGuide() {
    const cfg = SG_DATA[sgCat] || SG_DATA.suits;
    document.querySelectorAll('#sg-cat-tabs .mode-btn').forEach(b => b.classList.toggle('is-active', b.dataset.sg === sgCat));
    document.querySelectorAll('.sg-unit-btn').forEach(b => {
      const act = b.dataset.unit === sgUnit;
      b.style.background = act ? '#2c0813' : '#fff';
      b.style.color = act ? '#fff' : '#2c0813';
    });

    const lbl1 = document.getElementById('sg-lbl-1');
    const lbl2 = document.getElementById('sg-lbl-2');
    const wrap2 = document.getElementById('sg-in-2-wrap');
    const in1 = document.getElementById('sg-in-1');
    const in2 = document.getElementById('sg-in-2');
    const u = sgUnit === 'cm' ? 'cm' : 'in';

    if (sgCat === 'shoes') {
      lbl1.textContent = `Foot Length (${u})`;
      in1.placeholder = sgUnit === 'cm' ? 'e.g. 27' : 'e.g. 10.6';
      wrap2.style.display = 'none';
    } else if (sgCat === 'gowns') {
      lbl1.textContent = `Bust (${u})`;
      lbl2.textContent = `Waist (${u})`;
      in1.placeholder = sgUnit === 'cm' ? 'e.g. 92' : 'e.g. 36';
      in2.placeholder = sgUnit === 'cm' ? 'e.g. 74' : 'e.g. 29';
      wrap2.style.display = 'block';
    } else {
      lbl1.textContent = `Chest (${u})`;
      lbl2.textContent = `Waist (${u})`;
      in1.placeholder = sgUnit === 'cm' ? 'e.g. 104' : 'e.g. 41';
      in2.placeholder = sgUnit === 'cm' ? 'e.g. 86' : 'e.g. 34';
      wrap2.style.display = 'block';
    }

    const table = document.getElementById('sg-table');
    const thead = `<thead style="background:#2c0813; color:#fff;"><tr>${cfg.headers.map(h => `<th style="padding:0.55rem 0.65rem; font-weight:600;">${h}</th>`).join('')}</tr></thead>`;
    const tbody = cfg.rows.map((r, idx) => {
      const bg = idx % 2 === 0 ? '#fff' : '#faf5ea';
      if (sgCat === 'suits') {
        return `<tr style="background:${bg}; border-bottom:1px solid #ebe3d3;"><td style="padding:0.5rem 0.65rem; font-weight:700; color:#2c0813;">${r.label}</td><td style="padding:0.5rem 0.65rem;">${r.intl}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.chest)}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.waist)}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.shoulder)}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.sleeve)}</td></tr>`;
      }
      if (sgCat === 'gowns') {
        return `<tr style="background:${bg}; border-bottom:1px solid #ebe3d3;"><td style="padding:0.5rem 0.65rem; font-weight:700; color:#2c0813;">${r.label}</td><td style="padding:0.5rem 0.65rem;">${r.us}</td><td style="padding:0.5rem 0.65rem;">${r.intl}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.bust)}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.waist)}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.hips)}</td></tr>`;
      }
      return `<tr style="background:${bg}; border-bottom:1px solid #ebe3d3;"><td style="padding:0.5rem 0.65rem; font-weight:700; color:#2c0813;">${r.label}</td><td style="padding:0.5rem 0.65rem;">${r.uk}</td><td style="padding:0.5rem 0.65rem;">${r.us}</td><td style="padding:0.5rem 0.65rem;">${fmtRange(r.foot)}</td></tr>`;
    }).join('');
    table.innerHTML = thead + `<tbody>${tbody}</tbody>`;
    document.getElementById('sg-how-to-measure').innerHTML = cfg.howTo;
    const resEl = document.getElementById('sg-calc-result');
    if (resEl) resEl.style.display = 'none';
  }

  document.getElementById('btn-open-size-guide')?.addEventListener('click', () => {
    const cat = selectedProduct?.category || 'Suits';
    if (cat === 'Shoes') sgCat = 'shoes';
    else if (cat === 'Gowns' || cat === 'Female Traditional') sgCat = 'gowns';
    else sgCat = 'suits';
    renderSizeGuide();
    sgModal?.classList.add('is-open');
  });
  document.getElementById('btn-close-size-guide')?.addEventListener('click', () => sgModal?.classList.remove('is-open'));
  document.getElementById('size-guide-backdrop')?.addEventListener('click', () => sgModal?.classList.remove('is-open'));

  document.querySelectorAll('#sg-cat-tabs .mode-btn').forEach(btn => {
    btn.addEventListener('click', () => { sgCat = btn.dataset.sg; renderSizeGuide(); });
  });
  document.querySelectorAll('.sg-unit-btn').forEach(btn => {
    btn.addEventListener('click', () => { sgUnit = btn.dataset.unit; renderSizeGuide(); });
  });

  document.getElementById('btn-sg-calc')?.addEventListener('click', () => {
    const raw1 = parseFloat(document.getElementById('sg-in-1')?.value || '');
    const raw2 = parseFloat(document.getElementById('sg-in-2')?.value || '');
    const resEl = document.getElementById('sg-calc-result');
    if (!raw1 || Number.isNaN(raw1)) {
      if (resEl) {
        resEl.style.display = 'flex';
        resEl.innerHTML = `<span>Please enter your measurement first to calculate your size.</span>`;
      }
      return;
    }
    const v1 = sgUnit === 'cm' ? (raw1 / 2.54) : raw1;
    const v2 = !Number.isNaN(raw2) ? (sgUnit === 'cm' ? (raw2 / 2.54) : raw2) : null;
    const rows = SG_DATA[sgCat].rows;
    let best = rows[rows.length - 1];
    for (const r of rows) {
      if (sgCat === 'shoes' && v1 <= r.foot[1]) { best = r; break; }
      if (sgCat === 'gowns' && v1 <= r.bust[1] && (!v2 || v2 <= r.waist[1] + 1)) { best = r; break; }
      if (sgCat === 'suits' && v1 <= r.chest[1] && (!v2 || v2 <= r.waist[1] + 1)) { best = r; break; }
    }

    const noteText = sgCat === 'shoes'
      ? `Foot ${raw1}${sgUnit}`
      : `${sgCat === 'gowns' ? 'Bust' : 'Chest'} ${raw1}${sgUnit}${raw2 ? `, Waist ${raw2}${sgUnit}` : ''}`;

    if (resEl) {
      resEl.style.display = 'flex';
      resEl.innerHTML = `
        <span>✓ Recommended Size: <strong>${best.label}</strong> (${noteText})</span>
        <button type="button" id="btn-apply-sg-size" style="background:#166534; color:#fff; padding:0.3rem 0.65rem; border-radius:3px; font-size:0.72rem; font-weight:700; cursor:pointer;">Apply to Order</button>
      `;
      document.getElementById('btn-apply-sg-size')?.addEventListener('click', () => {
        const cmInput = document.getElementById('dr-custom-measure');
        if (cmInput) cmInput.value = `Rec: ${best.label} (${noteText})`;
        // Also select matching chip if available
        const chips = Array.from(document.querySelectorAll('#dr-size-chips .dr-size-btn'));
        const matchChip = chips.find(c => best.label.toLowerCase().includes(c.dataset.sz.toLowerCase()) || c.dataset.sz.toLowerCase().includes(best.label.split(' ')[0].toLowerCase()));
        if (matchChip) matchChip.click();
        sgModal?.classList.remove('is-open');
      });
    }
  });
})();
