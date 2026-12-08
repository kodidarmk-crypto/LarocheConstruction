(() => {
  const form = document.querySelector('#plan-download-form');
  const button = document.querySelector('#plan-download-button');
  const status = document.querySelector('#plan-download-status');
  if (!form || !button || !status) return;

  const params = new URLSearchParams(window.location.search);
  const orderId = params.get('order_id') || '';
  const key = `laroche-plan-download:${orderId}`;
  const tokenFromHash = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  let token = '';

  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    status.className = 'admin-status is-error';
    status.textContent = 'Ce lien de téléchargement est invalide.';
    return;
  }

  try {
    if (/^[A-Za-z0-9_-]{43}$/.test(tokenFromHash)) {
      token = tokenFromHash;
      sessionStorage.setItem(key, token);
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } else {
      token = sessionStorage.getItem(key) || '';
    }
  } catch {
    token = tokenFromHash;
  }

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    status.className = 'admin-status is-error';
    status.textContent = 'Jeton absent ou invalide. Ouvrez le lien personnel reçu par email.';
    return;
  }

  button.disabled = false;
  status.textContent = 'Lien prêt. Il restera utilisable jusqu’au premier téléchargement.';

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    status.className = 'admin-status';
    status.textContent = 'Préparation de votre téléchargement…';

    try {
      const response = await fetch('/api/plan-orders/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: orderId, token }),
        cache: 'no-store',
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        if (response.status === 410) {
          try { sessionStorage.removeItem(key); } catch { /* storage may be unavailable */ }
          status.className = 'admin-status is-error';
          status.textContent = result.message || 'Ce lien a déjà été utilisé.';
          return;
        }
        throw new Error(result.message || 'Le téléchargement n’a pas pu démarrer. Réessayez ou contactez-nous.');
      }

      const file = await response.blob();
      if (!file.size) throw new Error('Le fichier reçu est vide. Contactez-nous avant de réessayer.');
      const objectUrl = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `Laroche-plan-${orderId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      try { sessionStorage.removeItem(key); } catch { /* storage may be unavailable */ }
      status.className = 'admin-status is-success';
      status.textContent = 'Téléchargement lancé. Ce lien personnel a été utilisé et ne pourra plus servir.';
    } catch (error) {
      status.className = 'admin-status is-error';
      status.textContent = error instanceof Error
        ? `${error.message} Si le téléchargement avait commencé, le lien a peut-être déjà été consommé.`
        : 'Le téléchargement a échoué. Contactez-nous si le lien ne fonctionne plus.';
      button.disabled = false;
    }
  });
})();
