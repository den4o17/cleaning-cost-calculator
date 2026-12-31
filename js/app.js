/*
 * Интерфейс калькулятора себестоимости клининга.
 * Зависит от CleaningCalculator, CleaningStorage и CleaningAnalytics.
 */
(function () {
  'use strict';

  const Calc = window.CleaningCalculator;
  const Storage = window.CleaningStorage;
  const AnalyticsNS = window.CleaningAnalytics;
  const FeedbackNS = window.CleaningFeedback;

  if (!Calc || !Storage) {
    return;
  }

  const FIELD_KEYS = Calc.FIELD_KEYS;
  const COST_KEYS = Calc.COST_KEYS;
  const FORM_ERROR_KEY = Calc.FORM_ERROR_KEY;
  const EXAMPLE = Calc.EXAMPLE_INPUTS;
  const MAX_COMPARE = 4;
  const CALC_TRACK_DELAY = 1200;
  const ANNOUNCE_DELAY = 650;

  const numberFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const shareFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
  const savedDateFormatter = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  const printDateFormatter = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const TRASH_ICON =
    '<svg viewBox="0 0 20 20" width="17" height="17" fill="none" aria-hidden="true">' +
    '<path d="M4.5 6.2h11M8 6.2V4.4h4v1.8M6.2 6.2l.6 9.4h6.4l.6-9.4M8.4 9v4.2M11.6 9v4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const FEEDBACK_ICONS = {
    telegram:
      '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">' +
      '<path d="m3 9.7 13.4-5.9-2.7 12-4-3.6-2.2 2 .2-4.1 7.8-4.6-9.4 4.7L3 9.7Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '</svg>',
    email:
      '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">' +
      '<rect x="2.7" y="4.5" width="14.6" height="11" rx="2" stroke="currentColor" stroke-width="1.5"/>' +
      '<path d="m3.4 6 6.6 4.7L16.6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>',
    form:
      '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">' +
      '<path d="M4 4.5h12v8.8H8.2L4.8 16v-2.7H4V4.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M6.8 7.5h6.4M6.8 10.1h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
      '</svg>'
  };

  /* ------------------------------------------------------------------ */
  /* Вспомогательные функции                                             */
  /* ------------------------------------------------------------------ */

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function normalizeZero(value) {
    return Object.is(value, -0) ? 0 : value;
  }

  function formatNumber(value, formatter) {
    if (!Number.isFinite(value)) {
      return '—';
    }
    return (formatter || numberFormatter).format(normalizeZero(value));
  }

  function formatMoney(value) {
    return formatNumber(value) + ' ₽';
  }

  function formatPercent(value) {
    return formatNumber(value, shareFormatter) + '%';
  }

  function formatShare(value) {
    return formatNumber(value, shareFormatter) + '%';
  }

  function formatInputValue(value) {
    const number = typeof value === 'number' ? value : Calc.parseNumber(value);
    if (!Number.isFinite(number)) {
      return '';
    }
    return String(normalizeZero(number)).replace('.', ',');
  }

  function pluralize(value, one, few, many) {
    const abs = Math.abs(value);
    const mod100 = abs % 100;
    const mod10 = abs % 10;
    if (mod100 > 10 && mod100 < 20) {
      return many;
    }
    if (mod10 > 1 && mod10 < 5) {
      return few;
    }
    if (mod10 === 1) {
      return one;
    }
    return many;
  }

  function formatCleanings(value) {
    return formatNumber(value) + ' ' + pluralize(value, 'уборка', 'уборки', 'уборок') + ' в месяц';
  }

  function defaultName(values) {
    return 'Объект ' + formatNumber(values.area) + ' м²';
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function scrollToElement(element) {
    if (!element || typeof element.scrollIntoView !== 'function') {
      return;
    }
    element.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start'
    });
  }

  function focusHeading(id) {
    const heading = $(id);
    if (!heading) {
      return;
    }
    heading.setAttribute('tabindex', '-1');
    try {
      heading.focus({ preventScroll: true });
    } catch (error) {
      heading.focus();
    }
  }

  function getShareUrl() {
    try {
      const url = new URL(window.location.href);
      url.hash = '';
      url.search = '';
      return url.toString();
    } catch (error) {
      return String(window.location.origin || '') + String(window.location.pathname || '');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Ссылки на DOM                                                       */
  /* ------------------------------------------------------------------ */

  const form = $('calc-form');
  const nameInput = $('calc-name');
  const formMode = $('form-mode');
  const loadExampleBtn = $('load-example');
  const formAlert = $('form-alert');
  const btnNew = $('btn-new');
  const btnCompare = $('btn-compare');
  const compareCount = $('compare-count');
  const btnPrint = $('btn-print');
  const btnShare = $('btn-share');

  const resultCard = $('result-card');
  const resultStatusText = $('result-status-text');
  const resultMain = $('result-main');
  const resultEmpty = $('result-empty');
  const resultEmptyTitle = $('result-empty-title');
  const resultEmptyText = $('result-empty-text');
  const resultMetrics = $('result-metrics');
  const breakdown = $('breakdown');
  const resultNote = $('result-note');
  const announcer = $('result-announcer');
  const stackedBar = $('stacked-bar');

  const marginInsight = $('margin-insight');
  const marginInsightText = $('margin-insight-text');
  const marginBarFill = $('margin-bar-fill');

  const outputs = {
    priceMonth: $('out-price-month'),
    priceCleaning: $('out-price-cleaning'),
    margin: $('out-margin'),
    costMonth: $('out-cost-month'),
    profitMonth: $('out-profit-month'),
    costCleaning: $('out-cost-cleaning'),
    hoursMonth: $('out-hours-month'),
    breakdownTotal: $('out-breakdown-total'),
    laborDetail: $('out-labor-detail'),
    labor: $('out-labor'),
    laborShare: $('out-labor-share'),
    consumables: $('out-consumables'),
    consumablesShare: $('out-consumables-share'),
    transport: $('out-transport'),
    transportShare: $('out-transport-share'),
    other: $('out-other'),
    otherShare: $('out-other-share')
  };

  const bars = {
    labor: $('bar-labor'),
    consumables: $('bar-consumables'),
    transport: $('bar-transport'),
    other: $('bar-other')
  };

  const savedCount = $('saved-count');
  const storageWarning = $('storage-warning');
  const storageWarningText = $('storage-warning-text');
  const savedEmpty = $('saved-empty');
  const savedList = $('saved-list');
  const comparison = $('comparison');
  const comparisonTitle = $('comparison-title');
  const comparisonSub = $('comparison-sub');
  const comparisonTableWrap = $('comparison-table-wrap');
  const btnCloseCompare = $('btn-close-compare');

  const miniSummary = $('mini-summary');
  const miniPrice = $('mini-price');
  const toastRegion = $('toast-region');
  const printSheet = $('print-sheet');
  const analyticsSettingsBtn = $('analytics-settings');
  const feedbackStrip = $('feedback-strip');
  const feedbackPrompt = $('feedback-prompt');
  const feedbackHint = $('feedback-hint');
  const feedbackActions = $('feedback-actions');

  const fields = {};
  FIELD_KEYS.forEach(function (key) {
    fields[key] = {
      input: form.querySelector('[name="' + key + '"]'),
      wrapper: form.querySelector('[data-field="' + key + '"]'),
      error: $('error-' + key)
    };
  });

  /* ------------------------------------------------------------------ */
  /* Аналитика (загружается только после согласия посетителя)            */
  /* ------------------------------------------------------------------ */

  const analytics = AnalyticsNS && typeof AnalyticsNS.init === 'function'
    ? AnalyticsNS.init(window.CLEANING_ANALYTICS_CONFIG || { enabled: false })
    : { track: function () {}, isEnabled: function () { return false; }, resetConsent: function () {} };

  if (analyticsSettingsBtn && typeof analytics.isEnabled === 'function' && analytics.isEnabled()) {
    analyticsSettingsBtn.hidden = false;
    analyticsSettingsBtn.addEventListener('click', function () {
      analytics.resetConsent();
      window.location.reload();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Обратная связь (показывается только после настройки контактов)      */
  /* ------------------------------------------------------------------ */

  function initFeedback() {
    if (!feedbackStrip || !FeedbackNS || typeof FeedbackNS.buildFeedbackLinks !== 'function') {
      return;
    }

    const data = FeedbackNS.buildFeedbackLinks(window.CLEANING_FEEDBACK_CONFIG || {});
    if (!data) {
      feedbackStrip.hidden = true;
      return;
    }

    feedbackPrompt.textContent = data.prompt;
    feedbackHint.textContent = data.hint;
    feedbackActions.replaceChildren();

    data.links.forEach(function (link) {
      const anchor = document.createElement('a');
      anchor.className = 'btn btn-secondary btn-small feedback-link';
      anchor.href = link.href;

      if (link.external) {
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
      }

      const icon = el('span', 'feedback-link-icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = FEEDBACK_ICONS[link.type] || '';
      anchor.appendChild(icon);
      anchor.appendChild(document.createTextNode(link.label));

      if (link.external) {
        anchor.appendChild(el('span', 'sr-only', ' (откроется в новой вкладке)'));
      }

      feedbackActions.appendChild(anchor);
    });

    feedbackStrip.hidden = false;
  }

  /* ------------------------------------------------------------------ */
  /* Хранилище                                                           */
  /* ------------------------------------------------------------------ */

  function getStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  const store = Storage.createStore(getStorage());

  const state = {
    store: store,
    saved: [],
    selectedIds: new Set(),
    comparisonOpen: false,
    activeSavedId: null,
    touched: new Set(),
    submitAttempted: false,
    storageError: null,
    lastResult: null
  };

  let calcTrackTimer = null;
  let lastTrackedSignature = null;
  let announceTimer = null;

  /* ------------------------------------------------------------------ */
  /* Тосты                                                               */
  /* ------------------------------------------------------------------ */

  function showToast(message, variant) {
    if (!toastRegion) {
      return;
    }

    const toast = el('div', 'toast toast--' + (variant || 'success'), message);
    toastRegion.appendChild(toast);

    while (toastRegion.children.length > 3) {
      toastRegion.removeChild(toastRegion.firstElementChild);
    }

    window.setTimeout(function () {
      toast.classList.add('is-leaving');
      window.setTimeout(function () {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 220);
    }, variant === 'error' ? 5200 : 4200);
  }

  function storageErrorMessage(code) {
    switch (code) {
      case 'limit':
        return 'Можно сохранить не более ' + Storage.MAX_ITEMS + ' расчётов. Удалите лишние, чтобы добавить новый.';
      case 'quota':
        return 'В хранилище браузера закончилось место. Удалите старые расчёты или очистите данные сайта.';
      case 'corrupt':
        return 'Не удалось прочитать сохранённые данные: они повреждены. Очистите данные сайта в настройках браузера, чтобы снова включить сохранение.';
      case 'unavailable':
      default:
        return 'Браузер не разрешает сохранять данные на этом устройстве. Проверьте настройки приватности или откройте сайт в другом браузере.';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Расчёт и отрисовка результата                                       */
  /* ------------------------------------------------------------------ */

  function readRawForm() {
    const raw = { name: nameInput ? nameInput.value : '' };
    FIELD_KEYS.forEach(function (key) {
      raw[key] = fields[key].input.value;
    });
    return raw;
  }

  function snapshotInputs(values) {
    const snapshot = {};
    FIELD_KEYS.forEach(function (key) {
      snapshot[key] = values[key];
    });
    return snapshot;
  }

  function setFieldError(key, message, show) {
    const field = fields[key];
    if (!field) {
      return;
    }

    if (show && message) {
      field.wrapper.classList.add('has-error');
      field.error.textContent = message;
      field.error.hidden = false;
      field.input.setAttribute('aria-invalid', 'true');
    } else {
      field.wrapper.classList.remove('has-error');
      field.error.textContent = '';
      field.error.hidden = true;
      field.input.removeAttribute('aria-invalid');
    }
  }

  function renderFieldErrors(result) {
    FIELD_KEYS.forEach(function (key) {
      const message = result.errors[key];
      const show = Boolean(message) && (state.touched.has(key) || state.submitAttempted);
      setFieldError(key, message, show);
    });
  }

  function renderFormAlert(result) {
    const globalError = result.errors[FORM_ERROR_KEY];
    if (globalError || (!result.valid && state.submitAttempted)) {
      formAlert.textContent = globalError || 'Проверьте выделенные поля — расчёт пока невозможен.';
      formAlert.hidden = false;
    } else {
      formAlert.textContent = '';
      formAlert.hidden = true;
    }
  }

  function renderMarginInsight(result) {
    const hasMargin = Object.prototype.hasOwnProperty.call(result.values, 'margin');
    if (!hasMargin) {
      marginInsight.classList.add('is-muted');
      marginInsightText.textContent = 'Укажите маржу от 0 до 100%, чтобы увидеть распределение цены.';
      marginBarFill.style.width = '0%';
      return;
    }

    const margin = result.values.margin;
    const profitPart = document.createDocumentFragment();
    profitPart.appendChild(document.createTextNode('Из каждых 100 ₽ цены '));
    profitPart.appendChild(el('strong', '', formatNumber(margin) + ' ₽'));
    profitPart.appendChild(document.createTextNode(' — прибыль, '));
    profitPart.appendChild(el('strong', '', formatNumber(100 - margin) + ' ₽'));
    profitPart.appendChild(document.createTextNode(' — покрытие расходов.'));

    marginInsight.classList.remove('is-muted');
    marginInsightText.replaceChildren(profitPart);
    marginBarFill.style.width = Math.max(0, Math.min(100, margin)) + '%';
  }

  function barWidth(share) {
    return Math.max(0, Math.min(100, share)).toFixed(3) + '%';
  }

  function renderResult(result) {
    state.lastResult = result;

    if (!result.valid) {
      const hasGlobalError = Boolean(result.errors[FORM_ERROR_KEY]);

      resultCard.classList.add('is-empty');
      resultEmpty.hidden = false;
      resultMain.hidden = true;
      resultMetrics.hidden = true;
      breakdown.hidden = true;
      resultNote.hidden = true;
      resultStatusText.textContent = 'Заполните поля';
      resultEmptyTitle.textContent = hasGlobalError ? 'Слишком большие значения' : 'Заполните поля';
      resultEmptyText.textContent = hasGlobalError
        ? 'Уменьшите введённые значения — калькулятор не может показать корректный результат.'
        : 'Введите параметры объекта, чтобы увидеть себестоимость, цену договора и прибыль. Результат появится сразу после заполнения всех полей.';
      miniSummary.hidden = true;
      renderMarginInsight(result);
      return;
    }

    const values = result.values;
    const metrics = result.metrics;
    const shares = metrics.shares;

    resultCard.classList.remove('is-empty');
    resultEmpty.hidden = true;
    resultMain.hidden = false;
    resultMetrics.hidden = false;
    breakdown.hidden = false;
    resultNote.hidden = false;
    resultStatusText.textContent = 'Расчёт готов';

    outputs.priceMonth.textContent = formatNumber(metrics.pricePerMonth);
    outputs.priceCleaning.textContent = formatMoney(metrics.pricePerCleaning);
    outputs.margin.textContent = formatPercent(values.margin);
    outputs.costMonth.textContent = formatMoney(metrics.totalCost);
    outputs.profitMonth.textContent = formatMoney(metrics.profitPerMonth);
    outputs.costCleaning.textContent = formatMoney(metrics.costPerCleaning);
    outputs.hoursMonth.textContent = formatNumber(metrics.hoursPerMonth) + ' чел.-ч';
    outputs.breakdownTotal.textContent = formatMoney(metrics.totalCost);

    outputs.laborDetail.textContent = formatNumber(metrics.hoursPerMonth) + ' чел.-ч × ' + formatMoney(values.hourlyRate);
    outputs.labor.textContent = formatMoney(metrics.costs.labor);
    outputs.laborShare.textContent = formatShare(shares.labor);
    outputs.consumables.textContent = formatMoney(metrics.costs.consumables);
    outputs.consumablesShare.textContent = formatShare(shares.consumables);
    outputs.transport.textContent = formatMoney(metrics.costs.transport);
    outputs.transportShare.textContent = formatShare(shares.transport);
    outputs.other.textContent = formatMoney(metrics.costs.other);
    outputs.otherShare.textContent = formatShare(shares.other);

    COST_KEYS.forEach(function (key) {
      if (bars[key]) {
        bars[key].style.width = barWidth(shares[key]);
      }
    });

    if (metrics.totalCost > 0) {
      stackedBar.setAttribute(
        'aria-label',
        'Структура себестоимости: труд ' + formatShare(shares.labor) +
          ', расходники ' + formatShare(shares.consumables) +
          ', транспорт ' + formatShare(shares.transport) +
          ', прочие расходы ' + formatShare(shares.other)
      );
    } else {
      stackedBar.setAttribute('aria-label', 'Себестоимость равна нулю — структура расходов не сформирована');
    }

    resultNote.textContent =
      'Цена = ' + formatMoney(metrics.totalCost) +
      ' ÷ (1 − ' + formatNumber(values.margin) + ' / 100) = ' +
      formatMoney(metrics.pricePerMonth);

    miniSummary.hidden = false;
    miniPrice.textContent = formatMoney(metrics.pricePerMonth);
    renderMarginInsight(result);
  }

  function calculationSignature(values) {
    return FIELD_KEYS.map(function (key) {
      return String(values[key]);
    }).join('|');
  }

  function flushCalculationCompleted(result) {
    if (!result || !result.valid) {
      return;
    }

    const signature = calculationSignature(result.values);
    if (signature === lastTrackedSignature) {
      return;
    }

    lastTrackedSignature = signature;
    analytics.track('calculation_completed');
  }

  function scheduleCalculationCompleted(result) {
    if (calcTrackTimer) {
      window.clearTimeout(calcTrackTimer);
      calcTrackTimer = null;
    }

    if (!result.valid) {
      return;
    }

    const signature = calculationSignature(result.values);

    calcTrackTimer = window.setTimeout(function () {
      calcTrackTimer = null;

      const current = Calc.calculate(readRawForm());
      if (!current.valid || calculationSignature(current.values) !== signature) {
        return;
      }

      flushCalculationCompleted(current);
    }, CALC_TRACK_DELAY);
  }

  function announceResult(result) {
    if (announceTimer) {
      window.clearTimeout(announceTimer);
      announceTimer = null;
    }

    if (!result.valid || !announcer) {
      return;
    }

    const metrics = result.metrics;
    announceTimer = window.setTimeout(function () {
      announceTimer = null;
      announcer.textContent =
        'Расчёт обновлён. Цена договора ' + formatMoney(metrics.pricePerMonth) +
        ' в месяц, прибыль ' + formatMoney(metrics.profitPerMonth) + '.';
    }, ANNOUNCE_DELAY);
  }

  function handleFormChange(source) {
    const result = Calc.calculate(readRawForm());
    state.lastResult = result;

    if (result.valid) {
      state.submitAttempted = false;
    }

    renderFieldErrors(result);
    renderFormAlert(result);
    renderResult(result);

    if (source === 'input') {
      scheduleCalculationCompleted(result);
      announceResult(result);
    }

    return result;
  }

  function ensureValidForAction() {
    const result = Calc.calculate(readRawForm());

    if (result.valid) {
      return result;
    }

    state.lastResult = result;
    state.submitAttempted = true;
    FIELD_KEYS.forEach(function (key) {
      state.touched.add(key);
    });

    if (calcTrackTimer) {
      window.clearTimeout(calcTrackTimer);
      calcTrackTimer = null;
    }
    if (announceTimer) {
      window.clearTimeout(announceTimer);
      announceTimer = null;
    }

    renderFieldErrors(result);
    renderFormAlert(result);
    renderResult(result);

    const firstInvalidKey = FIELD_KEYS.find(function (key) {
      return Boolean(result.errors[key]);
    });

    if (firstInvalidKey) {
      const field = fields[firstInvalidKey];
      try {
        field.input.focus({ preventScroll: true });
      } catch (error) {
        field.input.focus();
      }
      scrollToElement(field.wrapper);
    } else {
      scrollToElement(formAlert);
    }

    showToast(result.errors[FORM_ERROR_KEY] || 'Заполните выделенные поля корректно, чтобы продолжить.', 'error');
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Заполнение и сброс формы                                            */
  /* ------------------------------------------------------------------ */

  function markDraftMode() {
    formMode.textContent = state.activeSavedId
      ? 'Изменения в сохранённом расчёте'
      : 'Черновик расчёта';
  }

  function loadIntoForm(values, options) {
    const opts = options || {};
    const source = values || {};

    if (nameInput) {
      nameInput.value = opts.name || '';
    }

    FIELD_KEYS.forEach(function (key) {
      fields[key].input.value = Object.prototype.hasOwnProperty.call(source, key)
        ? formatInputValue(source[key])
        : '';
    });

    state.activeSavedId = opts.activeSavedId || null;
    state.touched.clear();
    state.submitAttempted = false;
    formMode.textContent = opts.modeText || '';

    // Новый контекст расчёта: не отправляем отложенные события от прошлых полей.
    if (calcTrackTimer) {
      window.clearTimeout(calcTrackTimer);
      calcTrackTimer = null;
    }
    if (announceTimer) {
      window.clearTimeout(announceTimer);
      announceTimer = null;
    }
    lastTrackedSignature = null;

    handleFormChange('load');
    renderSaved();
    renderComparison();
  }

  function handleNewCalculation() {
    loadIntoForm(null, {
      name: '',
      activeSavedId: null,
      modeText: 'Новый расчёт'
    });

    const areaInput = fields.area.input;
    try {
      areaInput.focus({ preventScroll: true });
    } catch (error) {
      areaInput.focus();
    }
    scrollToElement(fields.area.wrapper);
    showToast('Форма очищена. Заполните поля для нового объекта.', 'info');
  }

  function handleLoadExample() {
    loadIntoForm(EXAMPLE, {
      name: '',
      activeSavedId: null,
      modeText: 'Открыт пример: офис 1000 м²'
    });
    showToast('Загружен пример для офиса 1000 м²', 'info');
  }

  /* ------------------------------------------------------------------ */
  /* Сохранение, загрузка и удаление расчётов                            */
  /* ------------------------------------------------------------------ */

  function getSavedEntries() {
    const entries = [];
    state.saved.forEach(function (item) {
      const result = Calc.calculate(item.inputs);
      if (result.valid) {
        entries.push({ item: item, result: result });
      }
    });
    return entries;
  }

  function pruneSelection(entries) {
    const list = entries || getSavedEntries();
    const validIds = new Set(list.map(function (entry) { return entry.item.id; }));
    Array.from(state.selectedIds).forEach(function (id) {
      if (!validIds.has(id)) {
        state.selectedIds.delete(id);
      }
    });
    return validIds;
  }

  function loadSavedFromStore() {
    const result = state.store.getAll();

    if (!result.ok) {
      state.saved = [];
      state.storageError = result.error;
      state.selectedIds.clear();
      state.comparisonOpen = false;
    } else {
      state.saved = result.items;
      state.storageError = null;
      pruneSelection(getSavedEntries());
    }

    if (state.activeSavedId && !state.saved.some(function (item) { return item.id === state.activeSavedId; })) {
      state.activeSavedId = null;
      markDraftMode();
    }

    renderSaved();
    renderComparison();
  }

  function handleSave(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }

    const result = ensureValidForAction();
    if (!result.valid) {
      return;
    }

    // Если пользователь сохраняет расчёт раньше задержки в 1,2 секунды,
    // фиксируем завершение расчёта перед событием сохранения.
    if (calcTrackTimer) {
      window.clearTimeout(calcTrackTimer);
      calcTrackTimer = null;
      flushCalculationCompleted(result);
    }

    const enteredName = nameInput ? nameInput.value.trim() : '';
    const name = enteredName || defaultName(result.values);
    const inputs = snapshotInputs(result.values);

    const saved = state.store.save({
      id: state.activeSavedId || undefined,
      name: name,
      inputs: inputs
    });

    if (!saved.ok) {
      state.storageError = saved.error;
      if (saved.error === 'corrupt' || saved.error === 'unavailable') {
        state.saved = [];
        state.selectedIds.clear();
        state.comparisonOpen = false;
      }
      renderSaved();
      renderComparison();
      showToast(storageErrorMessage(saved.error), 'error');
      return;
    }

    state.storageError = null;
    state.saved = saved.items;
    state.activeSavedId = saved.item.id;

    if (!enteredName && nameInput) {
      nameInput.value = saved.item.name;
    }

    pruneSelection(getSavedEntries());

    let autoSelected = state.selectedIds.has(saved.item.id);
    if (!autoSelected && state.selectedIds.size < MAX_COMPARE) {
      state.selectedIds.add(saved.item.id);
      autoSelected = true;
    }

    formMode.textContent = saved.created ? 'Сохранено в браузере' : 'Сохранённый расчёт обновлён';
    state.touched.clear();
    state.submitAttempted = false;
    renderFieldErrors(result);
    renderFormAlert(result);
    renderSaved();
    renderComparison();

    analytics.track('calculation_saved');

    if (saved.created && autoSelected) {
      showToast('Расчёт сохранён в браузере и отмечен для сравнения', 'success');
    } else if (saved.created) {
      showToast('Расчёт сохранён в браузере', 'success');
    } else {
      showToast('Изменения сохранены', 'success');
    }
  }

  function handleLoadSaved(id) {
    const item = state.saved.find(function (entry) { return entry.id === id; });

    if (!item) {
      showToast('Расчёт не найден. Возможно, он уже удалён.', 'error');
      loadSavedFromStore();
      return;
    }

    const result = Calc.calculate(item.inputs);
    if (!result.valid) {
      showToast('В сохранённом расчёте некорректные данные — открыть его нельзя.', 'error');
      return;
    }

    loadIntoForm(item.inputs, {
      name: item.name,
      activeSavedId: item.id,
      modeText: 'Открыт сохранённый расчёт'
    });

    focusHeading('calculator-title');
    scrollToElement($('calculator'));
    showToast('Расчёт «' + (item.name || defaultName(result.values)) + '» открыт', 'info');
  }

  function handleDeleteSaved(id) {
    const item = state.saved.find(function (entry) { return entry.id === id; });
    if (!item) {
      return;
    }

    const displayName = item.name || 'без названия';
    let confirmed = false;
    try {
      confirmed = window.confirm('Удалить расчёт «' + displayName + '»? Это действие нельзя отменить.');
    } catch (error) {
      confirmed = false;
    }

    if (!confirmed) {
      return;
    }

    const removed = state.store.remove(id);
    if (!removed.ok) {
      state.storageError = removed.error;
      if (removed.error === 'corrupt' || removed.error === 'unavailable') {
        state.saved = [];
        state.selectedIds.clear();
        state.comparisonOpen = false;
      }
      renderSaved();
      renderComparison();
      showToast(storageErrorMessage(removed.error), 'error');
      return;
    }

    state.storageError = null;
    state.saved = removed.items;
    state.selectedIds.delete(id);

    if (state.activeSavedId === id) {
      state.activeSavedId = null;
      markDraftMode();
    }

    if (state.comparisonOpen && state.selectedIds.size < 2) {
      state.comparisonOpen = false;
    }

    renderSaved();
    renderComparison();
    showToast('Расчёт удалён', 'success');
  }

  function formatSavedDate(isoString) {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return 'дата не указана';
    }
    return savedDateFormatter.format(date);
  }

  function buildSavedCard(entry) {
    const item = entry.item;
    const result = entry.result;
    const values = result.values;
    const metrics = result.metrics;

    const card = el('article', 'card saved-card' + (state.activeSavedId === item.id ? ' is-active' : ''));
    card.dataset.id = item.id;

    const top = el('div', 'saved-card-top');

    const compareLabel = el('label', 'compare-check');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.action = 'select';
    checkbox.checked = state.selectedIds.has(item.id);
    checkbox.disabled = !checkbox.checked && state.selectedIds.size >= MAX_COMPARE;
    checkbox.setAttribute('aria-label', 'Добавить расчёт «' + (item.name || defaultName(values)) + '» в сравнение');
    compareLabel.appendChild(checkbox);
    compareLabel.appendChild(el('span', '', 'Сравнить'));
    top.appendChild(compareLabel);

    const tools = el('div', 'saved-card-tools');
    if (state.activeSavedId === item.id) {
      tools.appendChild(el('span', 'active-tag', 'Открыт'));
    }

    const deleteBtn = el('button', 'icon-btn');
    deleteBtn.type = 'button';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.title = 'Удалить расчёт';
    deleteBtn.setAttribute('aria-label', 'Удалить расчёт «' + (item.name || defaultName(values)) + '»');
    deleteBtn.innerHTML = TRASH_ICON;
    tools.appendChild(deleteBtn);

    top.appendChild(tools);
    card.appendChild(top);

    card.appendChild(el('h3', 'saved-name', item.name || defaultName(values)));
    card.appendChild(el(
      'p',
      'saved-meta',
      formatNumber(values.area) + ' м² · ' + formatCleanings(values.cleanings) + ' · маржа ' + formatPercent(values.margin)
    ));

    const prices = el('div', 'saved-prices');
    const priceCell = el('div');
    priceCell.appendChild(el('span', '', 'Цена в месяц'));
    priceCell.appendChild(el('strong', '', formatMoney(metrics.pricePerMonth)));
    const profitCell = el('div');
    profitCell.appendChild(el('span', '', 'Прибыль в месяц'));
    profitCell.appendChild(el('strong', '', formatMoney(metrics.profitPerMonth)));
    prices.appendChild(priceCell);
    prices.appendChild(profitCell);
    card.appendChild(prices);

    const footer = el('div', 'saved-footer');
    footer.appendChild(el('span', 'saved-date', 'Сохранено ' + formatSavedDate(item.updatedAt)));

    const openBtn = el('button', 'btn btn-secondary btn-small', 'Открыть');
    openBtn.type = 'button';
    openBtn.dataset.action = 'load';
    footer.appendChild(openBtn);
    card.appendChild(footer);

    return card;
  }

  function pluralizeCount(value) {
    return value + ' ' + pluralize(value, 'расчёт', 'расчёта', 'расчётов');
  }

  function updateCompareBadge() {
    if (!compareCount) {
      return;
    }
    const count = state.selectedIds.size;
    compareCount.textContent = String(count);
    compareCount.hidden = count === 0;
  }

  function renderSaved() {
    if (state.storageError) {
      storageWarning.hidden = false;
      storageWarningText.textContent = storageErrorMessage(state.storageError);
    } else {
      storageWarning.hidden = true;
      storageWarningText.textContent = '';
    }

    const entries = getSavedEntries();
    pruneSelection(entries);

    savedCount.hidden = entries.length === 0;
    savedCount.textContent = pluralizeCount(entries.length);

    savedEmpty.hidden = entries.length > 0 || Boolean(state.storageError);
    savedList.hidden = entries.length === 0;
    savedList.replaceChildren();

    entries.forEach(function (entry) {
      savedList.appendChild(buildSavedCard(entry));
    });

    updateCompareBadge();
  }

  function syncSelectionUi() {
    if (!savedList) {
      return;
    }

    savedList.querySelectorAll('input[data-action="select"]').forEach(function (checkbox) {
      const card = checkbox.closest('.saved-card');
      if (!card) {
        return;
      }
      const checked = state.selectedIds.has(card.dataset.id);
      checkbox.checked = checked;
      checkbox.disabled = !checked && state.selectedIds.size >= MAX_COMPARE;
    });

    updateCompareBadge();
  }

  function handleSavedListClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) {
      return;
    }

    const card = actionEl.closest('.saved-card');
    if (!card) {
      return;
    }

    const id = card.dataset.id;
    if (actionEl.dataset.action === 'delete') {
      handleDeleteSaved(id);
    } else if (actionEl.dataset.action === 'load') {
      handleLoadSaved(id);
    }
  }

  function handleSavedListChange(event) {
    const checkbox = event.target.closest('input[data-action="select"]');
    if (!checkbox) {
      return;
    }

    const card = checkbox.closest('.saved-card');
    if (!card) {
      return;
    }

    const id = card.dataset.id;

    if (checkbox.checked) {
      if (state.selectedIds.size >= MAX_COMPARE) {
        checkbox.checked = false;
        showToast('В сравнении может быть не более ' + MAX_COMPARE + ' расчётов.', 'info');
        return;
      }
      state.selectedIds.add(id);
    } else {
      state.selectedIds.delete(id);
    }

    if (state.comparisonOpen && state.selectedIds.size < 2) {
      state.comparisonOpen = false;
      showToast('Для сравнения нужно оставить минимум два расчёта.', 'info');
    }

    syncSelectionUi();
    renderComparison();
  }

  /* ------------------------------------------------------------------ */
  /* Сравнение                                                           */
  /* ------------------------------------------------------------------ */

  function renderComparison() {
    const entries = getSavedEntries().filter(function (entry) {
      return state.selectedIds.has(entry.item.id);
    });

    if (!state.comparisonOpen || entries.length < 2) {
      state.comparisonOpen = false;
      comparison.hidden = true;
      comparisonTableWrap.replaceChildren();
      comparisonSub.textContent = '';
      return;
    }

    comparison.hidden = false;
    comparisonSub.replaceChildren(
      document.createTextNode('Выбрано расчётов: ' + entries.length + '. Показатели пересчитаны по сохранённым параметрам.'),
      el('span', 'compare-scroll-hint', ' Таблицу можно прокручивать вбок.')
    );

    const table = el('table', 'compare-table');
    table.appendChild(el('caption', 'sr-only', 'Сравнение сохранённых расчётов'));

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');

    const corner = el('th', '', 'Показатель');
    corner.scope = 'col';
    headRow.appendChild(corner);

    entries.forEach(function (entry) {
      const th = el('th', '', entry.item.name || defaultName(entry.result.values));
      th.scope = 'col';
      headRow.appendChild(th);
    });

    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    const rows = [
      {
        label: 'Площадь, м²',
        value: function (entry) { return formatNumber(entry.result.values.area); }
      },
      {
        label: 'Уборок в месяц',
        value: function (entry) { return formatNumber(entry.result.values.cleanings); }
      },
      {
        label: 'Цена за уборку',
        value: function (entry) { return formatMoney(entry.result.metrics.pricePerCleaning); }
      },
      {
        label: 'Себестоимость в месяц',
        value: function (entry) { return formatMoney(entry.result.metrics.totalCost); }
      },
      {
        label: 'Цена договора в месяц',
        className: 'row-emphasis',
        value: function (entry) { return formatMoney(entry.result.metrics.pricePerMonth); }
      },
      {
        label: 'Прибыль в месяц',
        className: 'row-profit',
        value: function (entry) { return formatMoney(entry.result.metrics.profitPerMonth); }
      },
      {
        label: 'Маржа',
        value: function (entry) { return formatPercent(entry.result.values.margin); }
      },
      {
        label: 'Трудозатраты в месяц',
        value: function (entry) { return formatNumber(entry.result.metrics.hoursPerMonth) + ' чел.-ч'; }
      }
    ];

    rows.forEach(function (row) {
      const tr = el('tr', row.className || '');
      const th = el('th', '', row.label);
      th.scope = 'row';
      tr.appendChild(th);

      entries.forEach(function (entry) {
        tr.appendChild(el('td', '', row.value(entry)));
      });

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    comparisonTableWrap.replaceChildren(table);
  }

  function handleCompareClick() {
    const entries = getSavedEntries();

    if (entries.length < 2) {
      showToast(
        entries.length === 0
          ? 'Сохранённых расчётов пока нет. Нажмите «Сохранить», чтобы добавить первый.'
          : 'Для сравнения сохраните ещё один расчёт: сейчас сохранён только один.',
        'info'
      );
      focusHeading('saved-title');
      scrollToElement($('saved'));
      return;
    }

    pruneSelection(entries);

    if (state.selectedIds.size < 2) {
      const added = [];
      entries.forEach(function (entry) {
        if (state.selectedIds.size < 2 && !state.selectedIds.has(entry.item.id)) {
          state.selectedIds.add(entry.item.id);
          added.push(entry);
        }
      });

      if (added.length > 0) {
        syncSelectionUi();
        showToast('Для сравнения выбраны первые два расчёта — отметьте нужные галочками в списке.', 'info');
      }
    }

    const wasOpen = state.comparisonOpen;
    state.comparisonOpen = true;
    renderComparison();
    focusHeading('comparison-title');
    scrollToElement(comparison);

    if (!wasOpen) {
      analytics.track('comparison_opened');
    }
  }

  function handleCloseComparison() {
    state.comparisonOpen = false;
    renderComparison();
    focusHeading('saved-title');
    scrollToElement($('saved'));
  }

  /* ------------------------------------------------------------------ */
  /* Печать                                                              */
  /* ------------------------------------------------------------------ */

  function printSection(title) {
    const section = el('section', 'print-section');
    section.appendChild(el('h2', '', title));
    return section;
  }

  function printTable(rows) {
    const table = el('table', 'print-table');
    const tbody = document.createElement('tbody');

    rows.forEach(function (row) {
      const tr = document.createElement('tr');
      const th = el('th', '', row[0]);
      th.scope = 'row';
      const td = el('td', '', row[1]);
      tr.appendChild(th);
      tr.appendChild(td);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    return table;
  }

  function formatPrintDate(date) {
    return printDateFormatter.format(date);
  }

  function renderPrintSheet(precomputed) {
    if (!printSheet) {
      return;
    }

    const result = precomputed || Calc.calculate(readRawForm());
    const doc = el('div', 'print-doc');

    const head = el('div', 'print-head');
    const headLeft = el('div');
    headLeft.appendChild(el('p', 'print-brand', 'Клининг-расчёт · калькулятор себестоимости уборки'));
    headLeft.appendChild(el('h1', 'print-title', 'Расчёт стоимости уборки офиса'));
    head.appendChild(headLeft);
    head.appendChild(el('div', 'print-date', formatPrintDate(new Date())));
    doc.appendChild(head);

    if (!result.valid) {
      doc.appendChild(el(
        'p',
        'print-empty-note',
        'Расчёт не заполнен. Вернитесь на страницу калькулятора, заполните все поля корректно и повторите печать.'
      ));

      const emptyFoot = el('div', 'print-foot');
      emptyFoot.appendChild(el(
        'p',
        '',
        'Расчёт ориентировочный. Он не учитывает расходы, которые вы не ввели, а также возможные изменения цен и условий договора.'
      ));
      emptyFoot.appendChild(el('p', '', 'Источник: ' + getShareUrl()));
      doc.appendChild(emptyFoot);
      printSheet.replaceChildren(doc);
      return;
    }

    const values = result.values;
    const metrics = result.metrics;
    const shares = metrics.shares;
    const enteredName = nameInput ? nameInput.value.trim() : '';

    const objectLine = el('p', 'print-object');
    objectLine.appendChild(el('strong', '', 'Объект: '));
    objectLine.appendChild(document.createTextNode(
      enteredName
        ? enteredName + ' · ' + formatNumber(values.area) + ' м² · ' + formatCleanings(values.cleanings)
        : formatNumber(values.area) + ' м² · ' + formatCleanings(values.cleanings)
    ));
    doc.appendChild(objectLine);

    const parameters = printSection('Параметры расчёта');
    parameters.appendChild(printTable([
      ['Площадь объекта', formatNumber(values.area) + ' м²'],
      ['Количество уборок в месяц', formatNumber(values.cleanings)],
      ['Производительность', formatNumber(values.productivity) + ' м²/чел.-ч'],
      ['Стоимость человеко-часа', formatMoney(values.hourlyRate)],
      ['Расходники в месяц', formatMoney(values.consumables)],
      ['Транспорт в месяц', formatMoney(values.transport)],
      ['Прочие расходы в месяц', formatMoney(values.other)],
      ['Целевая маржа', formatPercent(values.margin)]
    ]));
    doc.appendChild(parameters);

    const resultSection = printSection('Результат');
    const highlight = el('div', 'print-highlight');

    const monthlyHighlight = el('div');
    monthlyHighlight.appendChild(el('span', '', 'Цена договора в месяц'));
    monthlyHighlight.appendChild(el('strong', '', formatMoney(metrics.pricePerMonth)));
    highlight.appendChild(monthlyHighlight);

    const cleaningHighlight = el('div', 'print-highlight-profit');
    cleaningHighlight.appendChild(el('span', '', 'Цена одной уборки'));
    cleaningHighlight.appendChild(el('strong', '', formatMoney(metrics.pricePerCleaning)));
    highlight.appendChild(cleaningHighlight);

    resultSection.appendChild(highlight);
    resultSection.appendChild(printTable([
      ['Себестоимость в месяц', formatMoney(metrics.totalCost)],
      ['Прибыль в месяц', formatMoney(metrics.profitPerMonth)],
      ['Себестоимость одной уборки', formatMoney(metrics.costPerCleaning)],
      ['Прибыль с одной уборки', formatMoney(metrics.profitPerCleaning)],
      ['Человеко-часов за уборку', formatNumber(metrics.hoursPerCleaning)],
      ['Человеко-часов в месяц', formatNumber(metrics.hoursPerMonth)],
      ['Затраты на труд', formatMoney(metrics.laborCost)]
    ]));
    resultSection.appendChild(el(
      'p',
      'print-note',
      'Цена договора = себестоимость ÷ (1 − маржа ÷ 100) = ' +
        formatMoney(metrics.totalCost) + ' ÷ (1 − ' + formatNumber(values.margin) + ' / 100) = ' +
        formatMoney(metrics.pricePerMonth) + '. Маржа ' + formatPercent(values.margin) +
        ' — доля прибыли в цене договора.'
    ));
    doc.appendChild(resultSection);

    const structure = printSection('Структура себестоимости');
    structure.appendChild(printTable([
      ['Труд', formatMoney(metrics.costs.labor) + ' · ' + formatShare(shares.labor)],
      ['Расходники', formatMoney(metrics.costs.consumables) + ' · ' + formatShare(shares.consumables)],
      ['Транспорт', formatMoney(metrics.costs.transport) + ' · ' + formatShare(shares.transport)],
      ['Прочие расходы', formatMoney(metrics.costs.other) + ' · ' + formatShare(shares.other)],
      ['Итого', formatMoney(metrics.totalCost) + ' · ' + (metrics.totalCost > 0 ? '100%' : '0%')]
    ]));
    doc.appendChild(structure);

    const foot = el('div', 'print-foot');
    foot.appendChild(el(
      'p',
      '',
      'Расчёт ориентировочный. Он не учитывает расходы, которые вы не ввели, а также возможные изменения цен и условий договора. Проверьте результат перед отправкой коммерческого предложения.'
    ));
    foot.appendChild(el('p', '', 'Источник: ' + getShareUrl()));
    doc.appendChild(foot);

    printSheet.replaceChildren(doc);
  }

  function handlePrint() {
    const result = ensureValidForAction();
    if (!result.valid) {
      return;
    }

    renderPrintSheet(result);
    analytics.track('print_clicked');
    window.print();
  }

  /* ------------------------------------------------------------------ */
  /* Поделиться ссылкой                                                  */
  /* ------------------------------------------------------------------ */

  function legacyCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);

    const active = document.activeElement;
    let copied = false;

    try {
      area.focus();
      area.select();
      area.setSelectionRange(0, area.value.length);
      copied = document.execCommand('copy');
    } catch (error) {
      copied = false;
    }

    document.body.removeChild(area);

    if (active && typeof active.focus === 'function') {
      try {
        active.focus({ preventScroll: true });
      } catch (error) {
        active.focus();
      }
    }

    return copied;
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext !== false) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function handleShare() {
    analytics.track('share_clicked');
    const url = getShareUrl();

    copyText(url).then(function (copied) {
      if (copied) {
        showToast('Ссылка на калькулятор скопирована', 'success');
        return;
      }

      try {
        window.prompt('Скопируйте ссылку на калькулятор:', url);
      } catch (error) {
        showToast('Не удалось скопировать ссылку. Скопируйте адрес из строки браузера.', 'error');
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* События формы                                                       */
  /* ------------------------------------------------------------------ */

  function handleFormInput(event) {
    const target = event.target;

    if (target === nameInput) {
      markDraftMode();
      return;
    }

    if (!target || !target.name || !Object.prototype.hasOwnProperty.call(fields, target.name)) {
      return;
    }

    state.touched.add(target.name);
    markDraftMode();
    handleFormChange('input');
  }

  function handleFormFocusOut(event) {
    const target = event.target;

    if (!target || !target.name || !Object.prototype.hasOwnProperty.call(fields, target.name)) {
      return;
    }

    if (state.touched.has(target.name)) {
      return;
    }

    state.touched.add(target.name);
    handleFormChange('blur');
  }

  function handleStorageEvent(event) {
    if (event.key === null || event.key === state.store.key) {
      loadSavedFromStore();
    }
  }

  function bindEvents() {
    form.addEventListener('submit', handleSave);
    form.addEventListener('input', handleFormInput);
    form.addEventListener('focusout', handleFormFocusOut);

    loadExampleBtn.addEventListener('click', handleLoadExample);
    btnNew.addEventListener('click', handleNewCalculation);
    btnPrint.addEventListener('click', handlePrint);
    btnShare.addEventListener('click', handleShare);
    btnCompare.addEventListener('click', handleCompareClick);
    btnCloseCompare.addEventListener('click', handleCloseComparison);

    savedList.addEventListener('click', handleSavedListClick);
    savedList.addEventListener('change', handleSavedListChange);

    window.addEventListener('storage', handleStorageEvent);
    window.addEventListener('beforeprint', function () {
      renderPrintSheet();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Запуск                                                              */
  /* ------------------------------------------------------------------ */

  function initialize() {
    const yearNode = $('current-year');
    if (yearNode) {
      yearNode.textContent = String(new Date().getFullYear());
    }

    const initial = state.store.getAll();
    if (initial.ok) {
      state.saved = initial.items;
      state.storageError = null;
      pruneSelection(getSavedEntries());
    } else {
      state.saved = [];
      state.storageError = initial.error;
    }

    bindEvents();
    initFeedback();

    loadIntoForm(EXAMPLE, {
      name: '',
      activeSavedId: null,
      modeText: 'Открыт пример: офис 1000 м²'
    });
  }

  initialize();
})();
