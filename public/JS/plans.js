(() => {
  const form = document.querySelector('#plans-filter-form');
  const grid = document.querySelector('#plans-grid');
  const status = document.querySelector('#plans-filter-status');
  const typeSelect = document.querySelector('#plan-type');
  const surfaceSelect = document.querySelector('#plan-surface-filter');
  const priceSelect = document.querySelector('#plan-price-range');
  const specificFields = document.querySelector('#plan-specific-fields');
  const order = document.querySelector('#plan-order');
  const orderForm = document.querySelector('#plan-order-form');
  const orderStatus = document.querySelector('.plans-order-status');
  const newsletterStatus = document.querySelector('#plan-newsletter-status');
  const empty = document.querySelector('#plans-empty');
  const pagination = document.querySelector('#plans-pagination');
  const preview = document.querySelector('#plan-preview');
  const previewFrame = document.querySelector('#plan-preview-frame');
  const previewTitle = document.querySelector('#plan-preview-title');
  const previewStatus = document.querySelector('#plan-preview-status');
  const paymentLabel = document.querySelector('#plan-payment-label');
  const paymentReturnStatus = document.querySelector('#payment-return-status');
  const planOptions = window.LAROCHE_PLAN_OPTIONS;

  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));

  // Paiement : pays ouverts chez SasPay, méthodes par pays (documentation
  // officielle "Pays, réseaux et formats"). Le client choisit d'abord son
  // pays, puis sa méthode (Orange Money, MTN MoMo, carte...) ; le champ
  // numéro s'affiche pour le Mobile Money, une note pour la carte.
  const PAYMENT_METHODS = {
    CM: [
      { code: 'orange_cm', label: 'Orange Money', short: 'OM', hint: 'Push Orange Money' },
      { code: 'mtn_cm', label: 'MTN Mobile Money', short: 'MoMo', hint: 'MTN MoMo' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    BJ: [
      { code: 'mtn_bj', label: 'MTN Mobile Money', short: 'MoMo', hint: 'MTN MoMo Bénin' },
      { code: 'moov_bj', label: 'Moov Money', short: 'Moov', hint: 'Moov Bénin' },
      { code: 'celtiis_bj', label: 'Celtiis Cash', short: 'Celtiis', hint: 'Celtiis Bénin' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    BF: [
      { code: 'orange_bf', label: 'Orange Money', short: 'OM', hint: 'Orange Burkina Faso' },
      { code: 'moov_bf', label: 'Moov Money', short: 'Moov', hint: 'Moov Burkina Faso' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    CI: [
      { code: 'orange_ci', label: 'Orange Money', short: 'OM', hint: 'Composez le #144*82# avant de payer (code OTP)' },
      { code: 'mtn_ci', label: 'MTN Mobile Money', short: 'MoMo', hint: 'MTN MoMo CI' },
      { code: 'wave_ci', label: 'Wave', short: 'Wave', hint: 'Wave CI' },
      { code: 'moov_ci', label: 'Moov Money', short: 'Moov', hint: 'Moov CI' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    ML: [
      { code: 'orange_ml', label: 'Orange Money', short: 'OM', hint: 'Orange Mali' },
      { code: 'moov_ml', label: 'Moov Money', short: 'Moov', hint: 'Moov Mali' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    NE: [
      { code: 'airtel_ne', label: 'Airtel Money', short: 'Airtel', hint: 'Airtel Niger' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    SN: [
      { code: 'orange_sn', label: 'Orange Money', short: 'OM', hint: 'Orange Sénégal' },
      { code: 'wave_sn', label: 'Wave', short: 'Wave', hint: 'Wave Sénégal' },
      { code: 'freemoney_sn', label: 'Free Money', short: 'Free', hint: 'Free Sénégal' },
      { code: 'wizall_sn', label: 'Wizall', short: 'Wizall', hint: 'Un code vous sera demandé après le push' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    TG: [
      { code: 'moov_tg', label: 'Moov Money', short: 'Moov', hint: 'Moov Togo' },
      { code: 'togocel', label: 'Togocel Money', short: 'Togocel', hint: 'Togocel Togo' },
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
    CARD: [
      { code: 'card', label: 'Carte bancaire', short: 'Carte', hint: 'Visa / Mastercard', card: true },
    ],
  };
  const orderCountry = document.querySelector('#order-country');
  const methodList = document.querySelector('#order-method-list');
  const phoneField = document.querySelector('#order-phone-field');
  const phoneInput = document.querySelector('#order-phone');
  const phoneLabel = document.querySelector('#order-phone-label');
  const cardNote = document.querySelector('#order-card-note');
  const methodHelp = document.querySelector('#order-method-help');

  function selectedPaymentMethod() {
    return methodList?.querySelector('input[name="payment_method"]:checked')?.value || '';
  }

  function renderPaymentMethods() {
    if (!orderCountry || !methodList) return;
    const methods = PAYMENT_METHODS[orderCountry.value] || PAYMENT_METHODS.CM;
    methodList.innerHTML = methods.map((method, index) => `
      <label class="plan-order-method">
        <input type="radio" name="payment_method" value="${escapeHtml(method.code)}" data-card="${method.card ? '1' : ''}" ${index === 0 ? 'checked' : ''}>
        <span class="plan-order-method-card"><strong>${escapeHtml(method.label)}<small>${escapeHtml(method.hint)}</small></strong></span>
      </label>`).join('');
    methodList.querySelectorAll('input[name="payment_method"]').forEach((radio) => {
      radio.addEventListener('change', syncPaymentMethodDetail);
    });
    syncPaymentMethodDetail();
  }

  function syncPaymentMethodDetail() {
    if (!methodList) return;
    const checked = methodList.querySelector('input[name="payment_method"]:checked');
    const method = (PAYMENT_METHODS[orderCountry?.value] || []).find((candidate) => candidate.code === checked?.value);
    const isCard = checked?.dataset.card === '1';
    if (phoneField) phoneField.classList.toggle('is-hidden', isCard);
    if (phoneInput) {
      phoneInput.required = !isCard;
      if (isCard) phoneInput.value = '';
    }
    if (cardNote) cardNote.classList.toggle('is-hidden', !isCard);
    if (phoneLabel && method) phoneLabel.textContent = `Numéro ${method.label}`;
    if (methodHelp) {
      methodHelp.textContent = isCard
        ? 'Carte bancaire : les informations seront saisies sur la page sécurisée SasPay.'
        : method
          ? `Vous recevrez une demande de confirmation sur votre numéro ${method.label}.`
          : '';
    }
  }

  orderCountry?.addEventListener('change', renderPaymentMethods);
  renderPaymentMethods();

  if (!form || !grid) return;

  let plans = [];
  let filteredPlans = [];
  let currentPage = 1;
  let catalogueUnavailable = false;
  let currentOrderRequestId = null;
  let previewRequestVersion = 0;
  const pageSize = 20; // 4 * 5 per Modif.md

  const formatPrice = (price) => Number(price || 0).toLocaleString('fr-FR');
  const normalizeImagePath = (value = '') => String(value).replace(/(^|\/)image\//gi, '$1Images/');

  function createRequestId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function orderRequestIdFor(planId) {
    const key = `laroche-plan-order:${planId}`;
    try {
      const stored = sessionStorage.getItem(key);
      if (stored && /^[0-9a-f-]{36}$/i.test(stored)) return stored;
      const id = createRequestId();
      sessionStorage.setItem(key, id);
      return id;
    } catch {
      return createRequestId();
    }
  }

  const urlParams = new URLSearchParams(window.location.search);
  const returnedOrderId = urlParams.get('order_id');
  if (returnedOrderId) {
    if (paymentReturnStatus) {
      paymentReturnStatus.textContent = 'SasPay vérifie votre paiement côté serveur. Le retour sur cette page ne confirme pas le paiement.';
      paymentReturnStatus.classList.remove('is-hidden');
      verifyReturnedPayment(0);
    }
  }

  function showDownloadLink(url, label = 'Télécharger le plan sécurisé', prefix = 'Paiement confirmé. ') {
    if (!paymentReturnStatus) return;
    paymentReturnStatus.replaceChildren(document.createTextNode(prefix));
    const link = document.createElement('a');
    link.href = url;
    link.textContent = label;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    paymentReturnStatus.appendChild(link);
    paymentReturnStatus.classList.remove('is-hidden');
  }

  async function verifyReturnedPayment(attempt) {
    if (!paymentReturnStatus || !/^[0-9a-f-]{36}$/i.test(returnedOrderId || '')) return;
    try {
      const accessToken = sessionStorage.getItem(`laroche-order-access:${returnedOrderId}`);
      if (!accessToken) {
        paymentReturnStatus.textContent = 'Paiement de retour détecté. Ouvrez le lien personnel reçu par email pour télécharger votre plan.';
        return;
      }
      const response = await fetch(`/api/plan-orders/status?order_id=${encodeURIComponent(returnedOrderId)}`, {
        headers: { 'x-order-access-token': accessToken },
        cache: 'no-store',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error('Vérification indisponible.');
      if (['paid', 'failed', 'cancelled'].includes(result.status) && result.plan_id) {
        try { sessionStorage.removeItem(`laroche-plan-order:${result.plan_id}`); } catch { /* storage may be unavailable */ }
      }
      if (result.status === 'paid') {
        if (result.download_url) showDownloadLink(result.download_url, 'Ouvrir mon lien de téléchargement unique', 'Paiement confirmé. ');
        else if (result.download_used) paymentReturnStatus.textContent = 'Le lien de téléchargement a déjà été utilisé. Contactez-nous si le fichier ne vous est pas parvenu.';
        else paymentReturnStatus.textContent = 'Paiement confirmé. Votre lien de téléchargement personnel est en préparation ; consultez aussi votre email.';
        return;
      }
      if (result.status === 'failed' || result.status === 'cancelled') {
        paymentReturnStatus.textContent = 'Le paiement n’a pas été confirmé. Aucun plan n’a été remis.';
        return;
      }
      if (attempt < 5) {
        paymentReturnStatus.textContent = 'Paiement toujours en cours de vérification…';
        window.setTimeout(() => verifyReturnedPayment(attempt + 1), 5000);
      } else {
        paymentReturnStatus.textContent = 'Le statut est encore en attente. Actualisez cette page dans quelques instants pour vérifier de nouveau.';
      }
    } catch {
      paymentReturnStatus.textContent = 'Le statut de paiement est momentanément indisponible. Actualisez cette page pour réessayer.';
    }
  }

  function priceMatches(price, range) {
    const amount = Number(price || 0);
    if (!range) return true;
    if (range === 'free') return amount === 0;
    const match = /^(\d+)-(\d+)$/.exec(range);
    if (match) return amount >= Number(match[1]) && amount <= Number(match[2]);
    if (range.endsWith('-plus')) return amount > Number(range.slice(0, -5));
    return true;
  }

  function renderPlans() {
    const totalPages = Math.ceil(filteredPlans.length / pageSize) || 1;
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const start = (currentPage - 1) * pageSize;
    const visible = filteredPlans.slice(start, start + pageSize);

    if (visible.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('is-hidden');
      pagination.innerHTML = '';
      return;
    }

    empty.classList.add('is-hidden');
    grid.innerHTML = visible.map((plan) => {
      const price = Number(plan.price || 0);
      const isFree = price === 0;
      const priceBtnLabel = isFree ? 'Gratuit' : `${formatPrice(price)} FCFA`;
      const cover = normalizeImagePath(plan.cover_path || plan.coverUrl || '../Images/residential-pinned.jpg');
      const typeLabel = escapeHtml(plan.type_label || plan.type || 'PLAN');
      const surfaceLabel = escapeHtml(plan.surface_label || plan.surface || '');

      return `<article class="plan-card" data-plan-id="${escapeHtml(plan.id)}" data-plan-name="${escapeHtml(plan.name)}" data-price="${price}">
        <div>
          <button class="plan-image-button" type="button" data-plan-id="${escapeHtml(plan.id)}" data-title="${escapeHtml(plan.name)}" aria-label="Voir l’aperçu de ${escapeHtml(plan.name)}">
            <img class="plan-image" src="${escapeHtml(cover)}" alt="Aperçu de ${escapeHtml(plan.name)}" loading="lazy">
            <span class="plan-preview-hint">Voir l’aperçu du plan</span>
          </button>
          <p class="eyebrow plan-card-type">${typeLabel}${surfaceLabel ? ` — ${surfaceLabel}` : ''}</p>
          <h2 class="plan-card-title">${escapeHtml(plan.name)}</h2>
          <p class="plan-card-desc">${escapeHtml(plan.description || '')}</p>
        </div>
        <div class="plan-card-actions">
          ${isFree
            ? `<button class="button button-gold plan-free-btn" type="button" data-plan-id="${escapeHtml(plan.id)}">Gratuit <span>⬇</span></button>`
            : `<button class="button button-gold plan-buy-btn" type="button" data-plan-id="${escapeHtml(plan.id)}" data-plan-name="${escapeHtml(plan.name)}" data-price="${price}">${priceBtnLabel} <span>↗</span></button>`
          }
        </div>
      </article>`;
    }).join('');

    // Pagination: < 1 2 3 ... 99 >
    if (totalPages <= 1) {
      pagination.innerHTML = '';
    } else {
      let html = '';
      html += `<button type="button" class="page-prev" ${currentPage === 1 ? 'disabled style="opacity:0.4;cursor:default;"' : ''} data-page="${currentPage - 1}">&lt;</button>`;
      for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
          html += `<button type="button" class="${i === currentPage ? 'is-active' : ''}" data-page="${i}">${i}</button>`;
        } else if (i === currentPage - 3 || i === currentPage + 3) {
          html += `<span style="padding:8px 4px;color:var(--muted);">&hellip;</span>`;
        }
      }
      html += `<button type="button" class="page-next" ${currentPage === totalPages ? 'disabled style="opacity:0.4;cursor:default;"' : ''} data-page="${currentPage + 1}">&gt;</button>`;
      pagination.innerHTML = html;

      pagination.querySelectorAll('button[data-page]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = Number(btn.getAttribute('data-page'));
          if (p >= 1 && p <= totalPages && p !== currentPage) {
            currentPage = p;
            renderPlans();
            window.scrollTo({ top: grid.offsetTop - 100, behavior: 'smooth' });
          }
        });
      });
    }

    // Attach Free download listener
    grid.querySelectorAll('.plan-free-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const response = await fetch(`/api/public/plans/${encodeURIComponent(btn.dataset.planId)}/download`, { cache: 'no-store' });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || !result.download_url) throw new Error(result.message || 'Téléchargement indisponible.');
          showDownloadLink(result.download_url, 'Ouvrir le plan gratuit', 'Plan gratuit disponible. ');
        } catch (error) {
          if (paymentReturnStatus) {
            paymentReturnStatus.textContent = error instanceof Error ? error.message : 'Téléchargement indisponible.';
            paymentReturnStatus.classList.remove('is-hidden');
          }
        } finally { btn.disabled = false; }
      });
    });

    // Attach Buy listener
    grid.querySelectorAll('.plan-buy-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const planId = btn.getAttribute('data-plan-id');
        const planName = btn.getAttribute('data-plan-name');
        const price = Number(btn.getAttribute('data-price'));
        currentOrderRequestId = orderRequestIdFor(planId);

        document.querySelector('#order-plan-id').value = planId;
        document.querySelector('#order-plan-name').value = planName;
        document.querySelector('#order-plan-price').value = price;
        paymentLabel.textContent = `${formatPrice(price)} FCFA`;
        document.querySelector('#plan-order-title').textContent = `Commander : ${planName}`;

        orderStatus.textContent = '';
        order.classList.remove('is-hidden');
        document.querySelector('#order-last-name').focus();
      });
    });

    // Preview
    grid.querySelectorAll('.plan-image-button').forEach((button) => {
      button.addEventListener('click', async () => {
        const requestVersion = ++previewRequestVersion;
        previewTitle.textContent = button.dataset.title;
        previewFrame.src = 'about:blank';
        previewStatus.textContent = 'Chargement de l’aperçu…';
        preview.classList.remove('is-hidden');
        document.body.classList.add('plan-preview-open');
        button.disabled = true;
        try {
          const response = await fetch(`/api/public/plans/${encodeURIComponent(button.dataset.planId)}/preview`, { cache: 'no-store' });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || !result.preview_url) throw new Error(result.message || 'L’aperçu du plan est indisponible.');
          if (requestVersion !== previewRequestVersion || preview.classList.contains('is-hidden')) return;
          previewFrame.src = `${result.preview_url}#toolbar=0&navpanes=0&scrollbar=1&view=FitH`;
          previewFrame.title = `Aperçu de ${button.dataset.title}`;
          previewStatus.textContent = '';
        } catch (error) {
          if (requestVersion === previewRequestVersion && !preview.classList.contains('is-hidden')) {
            previewStatus.textContent = error instanceof Error ? error.message : 'L’aperçu du plan est indisponible.';
          }
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  async function loadPlans() {
    try {
      const response = await fetch('/api/public/plans');
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || `Impossible de charger les plans (${response.status}).`);
      }
      const data = await response.json();
      const list = Array.isArray(data) ? data : (data.plans || []);
      catalogueUnavailable = false;
      plans = list.filter((plan) => plan.status !== 'hidden');
      if (empty) empty.textContent = 'Aucun plan publié pour le moment.';
      applyFilters();
    } catch (error) {
      catalogueUnavailable = true;
      plans = [];
      if (empty) empty.textContent = 'Le catalogue est temporairement indisponible. Actualisez la page pour réessayer.';
      if (status) status.textContent = 'Impossible de charger le catalogue.';
      renderPlans();
      console.error('Chargement du catalogue des plans impossible.');
    }
  }

  function applyFilters() {
    const criteria = Object.fromEntries([...specificFields.querySelectorAll('select[data-filter-key]')]
      .filter((field) => field.value)
      .map((field) => [field.dataset.filterKey, field.value]));
    const selectedSurface = surfaceSelect.value;
    filteredPlans = plans.filter((plan) => {
      const planSurfaces = Array.isArray(plan.surfaces) ? plan.surfaces : String(plan.surfaces || '').split(/\s+/);
      const surfaceMatches = !selectedSurface || plan.surface === selectedSurface || planSurfaces.includes(selectedSurface);
      const planCriteria = plan.quiz_criteria && typeof plan.quiz_criteria === 'object' ? plan.quiz_criteria : {};
      return (!typeSelect.value || plan.type === typeSelect.value)
        && surfaceMatches
        && priceMatches(plan.price, priceSelect.value)
        && Object.entries(criteria).every(([key, value]) => planCriteria[key] === value);
    });
    currentPage = 1;
    renderPlans();
    if (status) {
      status.textContent = catalogueUnavailable
        ? 'Impossible de charger le catalogue.'
        : filteredPlans.length === 0
          ? plans.length === 0 ? 'Aucun plan publié pour le moment.' : 'Aucun plan ne correspond encore à ces critères.'
        : `${filteredPlans.length} plan${filteredPlans.length > 1 ? 's' : ''} disponible${filteredPlans.length > 1 ? 's' : ''}.`;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    applyFilters();
  });
  document.querySelector('#plans-filter-reset')?.addEventListener('click', () => {
    typeSelect.value = '';
    surfaceSelect.value = '';
    priceSelect.value = '';
    renderSpecificFields('');
    applyFilters();
    form.reset();
  });
  priceSelect.addEventListener('change', applyFilters);
  surfaceSelect.addEventListener('change', applyFilters);
  specificFields.addEventListener('change', applyFilters);
  typeSelect.addEventListener('change', () => {
    renderSpecificFields(typeSelect.value);
    applyFilters();
  });

  function renderSpecificFields(type, selectedValues = {}) {
    const fields = planOptions.catalogueGroups?.[type] || [];
    specificFields.innerHTML = fields.map(({ name, label, options }) => `<label><span>${escapeHtml(label)}</span><select name="${escapeHtml(name)}" data-filter-key="${escapeHtml(name)}"><option value="">Tous</option>${options.map(({ value, label: optionLabel }) => `<option value="${escapeHtml(value)}">${escapeHtml(optionLabel)}</option>`).join('')}</select></label>`).join('');
    for (const [name, value] of Object.entries(selectedValues)) {
      const field = [...specificFields.querySelectorAll('select[data-filter-key]')]
        .find((candidate) => candidate.dataset.filterKey === name);
      if (field && [...field.options].some((option) => option.value === value)) field.value = value;
    }
  }

  const query = new URLSearchParams(window.location.search);
  if ([...typeSelect.options].some((option) => option.value === query.get('type'))) typeSelect.value = query.get('type');
  if ([...surfaceSelect.options].some((option) => option.value === query.get('surface'))) surfaceSelect.value = query.get('surface');
  if ([...priceSelect.options].some((option) => option.value === query.get('priceRange'))) priceSelect.value = query.get('priceRange');
  renderSpecificFields(typeSelect.value, Object.fromEntries(query.entries()));

  // Close modals
  document.querySelector('#plan-order-close')?.addEventListener('click', () => order.classList.add('is-hidden'));
  order?.addEventListener('click', (e) => { if (e.target === order) order.classList.add('is-hidden'); });
  document.querySelector('#plan-preview-close')?.addEventListener('click', closePreview);
  preview?.querySelector('.plan-preview-backdrop')?.addEventListener('click', closePreview);
  function closePreview() {
    previewRequestVersion += 1;
    preview.classList.add('is-hidden');
    previewFrame.src = 'about:blank';
    previewStatus.textContent = '';
    document.body.classList.remove('plan-preview-open');
  }

  // Initialiser le checkout hébergé SasPay depuis le serveur.
  orderForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!orderForm.checkValidity()) {
      orderForm.reportValidity();
      return;
    }
    const button = document.querySelector('#plan-submit-btn');
    button.disabled = true;
    button.classList.add('is-loading');
    orderStatus.textContent = 'Initialisation du paiement sécurisé SasPay…';

    const payload = {
      plan_id: document.querySelector('#order-plan-id').value,
      client_request_id: currentOrderRequestId || orderRequestIdFor(document.querySelector('#order-plan-id').value),
      plan_name: document.querySelector('#order-plan-name').value,
      last_name: document.querySelector('#order-last-name').value,
      first_name: document.querySelector('#order-first-name').value,
      name: `${document.querySelector('#order-first-name').value} ${document.querySelector('#order-last-name').value}`.trim(),
      email: document.querySelector('#order-email').value,
      phone: document.querySelector('#order-phone').value,
      country: document.querySelector('#order-country')?.value || 'CM',
      payment_method: selectedPaymentMethod(),
      price: document.querySelector('#order-plan-price').value
    };
    const newsletterConsent = document.querySelector('#plan-newsletter-consent').checked;

    try {
      const newsletterRequest = newsletterConsent
        ? fetch('/api/newsletter/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: payload.email, source: 'plan-order', consent: true })
        }).then(async (newsletterResponse) => {
          const newsletterResult = await newsletterResponse.json().catch(() => ({}));
          if (!newsletterResponse.ok || newsletterResult.ok !== true) throw new Error('Newsletter subscription was not confirmed.');
          newsletterStatus.textContent = newsletterResult.email_sent
            ? 'Votre consentement à la newsletter est enregistré ; le lien de désinscription a été envoyé par email.'
            : 'Votre consentement à la newsletter est enregistré ; le lien de désinscription par email n’a pas pu être envoyé. Contactez-nous pour un retrait.';
        }).catch(() => {
          newsletterStatus.textContent = 'Votre commande est indépendante de la newsletter ; votre inscription n’a pas pu être confirmée. Vous pourrez réessayer plus tard.';
        })
        : Promise.resolve().then(() => {
          newsletterStatus.textContent = 'Vous n’avez pas demandé l’inscription à la newsletter.';
        });
      const [response] = await Promise.all([
        fetch('/api/plan-orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }),
        newsletterRequest
      ]);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || `Erreur serveur (${response.status})`);
      }
      if (result.order_id && result.order_access_token) {
        try { sessionStorage.setItem(`laroche-order-access:${result.order_id}`, result.order_access_token); } catch { /* email link remains available */ }
      }
      const paymentUrl = result.payment_url || result.paymentUrl;
      if (!paymentUrl) throw new Error('Le paiement n’a pas été initialisé. Aucun paiement n’est confirmé.');
      orderStatus.textContent = 'Redirection vers le paiement sécurisé SasPay…';
      window.location.href = paymentUrl;
    } catch (error) {
      orderStatus.textContent = error.message;
    } finally {
      button.disabled = false;
      button.classList.remove('is-loading');
    }
  });

  loadPlans();
})();
