(() => {
  const form = document.querySelector('#project-quiz');
  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
  if (!form) return;
  const steps = [...form.querySelectorAll('.quiz-step')];
  const next = document.querySelector('#quiz-next');
  const previous = document.querySelector('#quiz-prev');
  const progressBar = document.querySelector('#quiz-progress-bar');
  const stepLabel = document.querySelector('#quiz-step-label');
  const summary = document.querySelector('#project-summary');
  const leadStatus = document.querySelector('#lead-status');
  const leadConfirmation = document.querySelector('#lead-confirmation');
  const choosePlan = document.querySelector('#choose-plan');
  const newsletterConsent = document.querySelector('#project-newsletter-consent');
  const newsletterRetry = document.querySelector('#newsletter-retry');
  const budgetInput = document.querySelector('#project-budget');
  const quizActions = document.querySelector('.quiz-actions');
  let currentStep = 0;
  let currentBudget = 0;
  let quoteWasSent = false;
  const planOptions = window.LAROCHE_PLAN_OPTIONS;
  const baseBudget = { residential: 18000000, commercial: 30000000, industrial: 45000000, renovation: 12000000, civil: 28000000, management: 8000000 };
  const surfaceFactor = { 'under-100': 0, '100-200': 8000000, '200-300': 19000000, 'over-300': 32000000 };
  const finishFactor = { essential: 0, comfort: 9000000, premium: 22000000 };
  const locationFactor = { douala: 0, 'other-cameroon': 3500000, other: 9000000 };

  function selected(name) { return form.querySelector(`input[name="${name}"]:checked`); }
  function renderParameters(type) {
    const config = planOptions.types[type] || planOptions.types.residential;
    const titles = {
      residential: ['Paramétrez votre résidence', 'Précisez les pièces essentielles de votre future maison.'],
      commercial: ['Paramétrez votre bâtiment commercial', 'Décrivez l’usage et l’organisation de votre espace professionnel.'],
      industrial: ['Paramétrez votre projet industriel', 'Indiquez les grandes contraintes de votre site industriel.'],
      renovation: ['Paramétrez votre rénovation', 'Précisez le bâtiment existant et l’ampleur des travaux.'],
      civil: ['Paramétrez votre projet de génie civil', 'Décrivez l’infrastructure et les travaux à prévoir.'],
      management: ['Paramétrez votre mission de gestion', 'Indiquez le niveau d’accompagnement dont vous avez besoin.']
    };
    document.querySelector('#parameters-title').textContent = titles[type]?.[0] || titles.residential[0];
    document.querySelector('#parameters-help').textContent = titles[type]?.[1] || titles.residential[1];
    document.querySelector('#parameter-groups').innerHTML = config.groups.map(({ name, label, options }) => `<div class="parameter-group"><h3>${label}</h3><div class="quiz-options compact">${options.map(({ value, label: optionLabel, cost }, index) => `<label><input type="radio" name="${name}" value="${value}" data-cost="${cost}" ${index === 0 ? 'required' : ''}><span>${optionLabel}</span></label>`).join('')}</div></div>`).join('');
  }
  function hasStepSelection(step) {
    if (step.dataset.step === '3') return [...step.querySelectorAll('.parameter-group')].every(group => group.querySelector(':checked'));
    if (step.dataset.step === '7') return [...step.querySelectorAll('input[required]')].every(input => input.checkValidity());
    return Boolean(step.querySelector(':checked'));
  }
  function showStep(index) {
    currentStep = index;
    steps.forEach((step, i) => step.classList.toggle('is-active', i === index));
    stepLabel.textContent = `Étape ${index + 1} sur ${steps.length}`;
    if (progressBar) progressBar.style.width = `${((index + 1) / steps.length) * 100}%`;
    previous.hidden = index === 0;
    previous.disabled = index === 0;
    next.textContent = index === steps.length - 1 ? 'Voir mon estimation ↗' : 'Continuer ↗';
  }
  function updateSummary() {
    const type = selected('type')?.value;
    if (!type) return;
    currentBudget = calculateBudget(type);
    const formatted = `${Math.round(currentBudget / 1000000)} à ${Math.round((currentBudget * 1.18) / 1000000)} millions FCFA`;
    summary.innerHTML = `<p class="eyebrow">ESTIMATION INDICATIVE</p><strong>${formatted}</strong><p>Cette fourchette sera affinée après étude de votre terrain, de vos plans et de vos choix techniques.</p><small>Les montants affichés sont indicatifs et ne constituent pas un devis.</small>`;
    budgetInput.value = currentBudget;
  }
  function calculateBudget(type) {
    const parameterCost = [...form.querySelectorAll('#parameter-groups input:checked')].reduce((total, input) => total + Number(input.dataset.cost || 0), 0);
    return baseBudget[type] + parameterCost + (surfaceFactor[selected('surface')?.value] || 0) + (finishFactor[selected('finish')?.value] || 0) + (locationFactor[selected('location')?.value] || 0);
  }
  function quizAnswers() {
    return [...form.querySelectorAll('input:checked')].reduce((answers, input) => {
      const label = input.closest('label');
      const value = label?.querySelector('span')?.textContent.trim() || input.value;
      answers[input.name] = value;
      return answers;
    }, {});
  }
  async function sendLead() {
    const lead = Object.fromEntries(new FormData(form).entries());
    const payload = {
      contact: { lastName: lead.lastName, firstName: lead.firstName, email: lead.email, phone: lead.phone, budget: lead.budget },
      estimate: { amount: currentBudget, display: summary.querySelector('strong')?.textContent || '' },
      quiz: quizAnswers(),
      newsletter_consent: newsletterConsent.checked
    };
    const response = await fetch('/api/project-leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok && !result.quote) throw new Error(`Erreur serveur (${response.status})`);
    return result;
  }
  next.addEventListener('click', async () => {
    if (!hasStepSelection(steps[currentStep])) {
      steps[currentStep].classList.add('has-error');
      return;
    }
    steps[currentStep].classList.remove('has-error');
    if (currentStep < steps.length - 1) {
      showStep(currentStep + 1);
      if (currentStep === steps.length - 2) {
        currentBudget = calculateBudget(selected('type')?.value);
        budgetInput.value = currentBudget;
      }
    } else {
      next.disabled = true;
      next.classList.add('is-loading');
      leadStatus.className = 'lead-status';
      leadStatus.textContent = 'Envoi de votre demande…';
      try {
        updateSummary();
        const result = await sendLead();
        if (result.quote?.status === 'sent') {
          quoteWasSent = true;
          leadConfirmation.querySelector('h3').textContent = 'Votre demande a été transmise à Laroche Construction.';
          leadConfirmation.querySelector('p').textContent = newsletterConsent.checked
            ? result.newsletter?.status === 'subscribed'
              ? result.newsletter?.email_sent
                ? 'La demande de devis a été transmise. Votre inscription est enregistrée et le lien de désinscription a été envoyé séparément par email.'
                : 'La demande de devis a été transmise. Votre consentement à la newsletter est enregistré ; le lien de désinscription par email n’a pas pu être envoyé. Contactez-nous pour un retrait.'
              : 'La demande de devis a été transmise, mais l’inscription à la newsletter a échoué. Vous pouvez la réessayer séparément.'
            : 'La demande de devis a été transmise. Aucune inscription à la newsletter n’a été effectuée.';
          newsletterRetry.hidden = result.newsletter?.status !== 'failed';
          leadStatus.textContent = '';
          leadConfirmation.classList.remove('is-hidden');
          quizActions.classList.add('is-hidden');
        } else if (result.quote?.status === 'processing') {
          leadConfirmation.querySelector('h3').textContent = 'Votre demande a bien été enregistrée.';
          leadConfirmation.querySelector('p').textContent = 'Vos réponses ont été enregistrées. La notification à notre équipe est en cours de vérification ; contactez-nous si vous ne recevez pas de retour.';
          newsletterRetry.hidden = result.newsletter?.status !== 'failed';
          leadStatus.textContent = '';
          leadConfirmation.classList.remove('is-hidden');
          quizActions.classList.add('is-hidden');
        } else {
          leadStatus.classList.add('is-error');
          newsletterRetry.hidden = result.newsletter?.status !== 'failed';
          leadStatus.textContent = result.newsletter?.status === 'subscribed'
            ? 'Votre consentement newsletter est enregistré, mais le devis n’a pas été transmis. Vous pouvez réessayer.'
            : result.newsletter?.status === 'failed'
              ? 'Le devis n’a pas été transmis et l’inscription à la newsletter a échoué. Vous pouvez réessayer chaque action séparément.'
              : 'Le devis n’a pas été transmis. Vous pouvez réessayer.';
        }
      } catch (error) {
        leadStatus.classList.add('is-error');
        leadStatus.textContent = 'Le statut de l’envoi n’a pas pu être confirmé. Contactez-nous avant de renvoyer votre demande afin d’éviter un doublon.';
        console.error('Envoi du projet impossible :', error);
      } finally {
        next.disabled = false;
        next.classList.remove('is-loading');
      }
    }
  });
  previous.addEventListener('click', () => showStep(Math.max(0, currentStep - 1)));
  form.querySelectorAll('input[name="type"]').forEach((input) => input.addEventListener('change', () => renderParameters(input.value)));
  choosePlan.addEventListener('click', () => {
    const type = selected('type')?.value || '';
    const params = new URLSearchParams();
    const filterNames = ['type', 'surface', 'finish', 'location', ...(planOptions.types[type]?.groups || []).map(({ name }) => name)];
    for (const name of filterNames) {
      const answer = selected(name);
      if (answer) params.set(name, answer.value);
    }
    window.location.assign(`/plans?${params.toString()}`);
  });
  newsletterRetry.addEventListener('click', async () => {
    newsletterRetry.disabled = true;
    leadStatus.className = 'lead-status';
    leadStatus.textContent = 'Nouvel essai d’inscription…';
    try {
      const email = form.querySelector('input[name="email"]').value;
      const response = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: 'project-quiz', consent: true })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) throw new Error(result.message || `Erreur serveur (${response.status})`);
      newsletterRetry.hidden = true;
      if (quoteWasSent) {
        leadConfirmation.querySelector('p').textContent = result.email_sent
          ? 'La demande de devis a été transmise. Votre consentement à la newsletter est enregistré et le lien de désinscription a été envoyé par email.'
          : 'La demande de devis a été transmise. Votre consentement à la newsletter est enregistré ; le lien de désinscription par email n’a pas pu être envoyé. Contactez-nous pour un retrait.';
        leadStatus.textContent = '';
      } else {
        leadStatus.className = 'lead-status';
        leadStatus.textContent = result.email_sent
          ? 'Votre consentement à la newsletter est enregistré et le lien de désinscription a été envoyé par email. Le statut du devis reste indépendant.'
          : 'Votre consentement à la newsletter est enregistré, mais le lien de désinscription par email n’a pas pu être envoyé. Le statut du devis reste indépendant ; contactez-nous pour un retrait.';
      }
    } catch (error) {
      leadStatus.classList.add('is-error');
      leadStatus.textContent = 'L’inscription à la newsletter n’a pas abouti. Réessayez plus tard.';
      console.error('Nouvel essai newsletter impossible :', error);
    } finally {
      newsletterRetry.disabled = false;
    }
  });
  renderParameters(selected('type')?.value || 'residential');
  showStep(0);
})();
