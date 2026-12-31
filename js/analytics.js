/*
 * Необязательная аналитика.
 *
 * Принципы:
 *  - по умолчанию всё выключено (см. analytics-config.js);
 *  - без явного согласия посетителя внешние счётчики не загружаются;
 *  - передаются только названия разрешённых событий, без параметров;
 *  - ошибки аналитики никогда не влияют на работу калькулятора.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.CleaningAnalytics = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const EVENTS = Object.freeze([
    'calculation_completed',
    'calculation_saved',
    'print_clicked',
    'share_clicked',
    'comparison_opened'
  ]);

  const CONSENT_KEY = 'cleaning-cost-calculator:analytics-consent:v1';
  const YANDEX_SCRIPT_URL = 'https://mc.yandex.ru/metrika/tag.js';

  // Вебвизор, карта кликов и отслеживание ссылок отключены: собираем минимум.
  const YANDEX_SETTINGS = Object.freeze({
    clickmap: false,
    trackLinks: false,
    accurateTrackBounce: true,
    webvisor: false,
    trackHash: false
  });

  function isAllowedEvent(name) {
    return typeof name === 'string' && EVENTS.indexOf(name) !== -1;
  }

  /**
   * Единственный формат полезной нагрузки: только имя события.
   * Любые попытки передать дополнительные данные игнорируются.
   */
  function buildEventPayload(name) {
    if (!isAllowedEvent(name)) {
      return null;
    }
    return { event: name };
  }

  function normalizeEndpoint(value) {
    if (typeof value !== 'string') {
      return null;
    }

    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    let url;
    try {
      url = new URL(trimmed);
    } catch (error) {
      return null;
    }

    const isLocalHttp =
      url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1' || url.hostname === '[::1]');

    if (url.protocol !== 'https:' && !isLocalHttp) {
      return null;
    }

    url.hash = '';
    return url.toString();
  }

  function normalizeConfig(config) {
    const source = config && typeof config === 'object' ? config : {};
    const wantsEnabled = source.enabled === true;

    let provider = null;
    let metrikaId = null;
    let endpoint = null;

    if (wantsEnabled && source.provider === 'yandex-metrika') {
      const id = Number(source.yandexMetrikaId);
      if (Number.isInteger(id) && id > 0) {
        provider = 'yandex-metrika';
        metrikaId = id;
      }
    } else if (wantsEnabled && source.provider === 'endpoint') {
      endpoint = normalizeEndpoint(source.endpoint);
      if (endpoint) {
        provider = 'endpoint';
      }
    }

    return {
      enabled: wantsEnabled && provider !== null,
      provider: provider,
      metrikaId: metrikaId,
      endpoint: endpoint,
      requireConsent: source.requireConsent !== false,
      debug: source.debug === true
    };
  }

  /**
   * Ядро, не зависящее от DOM. Адаптеры передаются снаружи — это позволяет
   * тестировать логику согласия и отправки событий без браузера.
   *
   * adapters: getConsent, setConsent, removeConsent, showConsent, hideConsent,
   *           initMetrika, sendMetrika, sendEndpoint
   */
  function createController(config, adapters) {
    const settings = normalizeConfig(config);
    const hooks = adapters || {};
    let active = false;

    function callAdapter(name) {
      const fn = hooks[name];
      if (typeof fn !== 'function') {
        return undefined;
      }
      const args = Array.prototype.slice.call(arguments, 1);
      try {
        return fn.apply(hooks, args);
      } catch (error) {
        return undefined;
      }
    }

    function debugLog(message) {
      if (settings.debug && root && root.console && typeof root.console.info === 'function') {
        root.console.info('[analytics] ' + message);
      }
    }

    function readConsent() {
      const value = callAdapter('getConsent');
      return value === 'granted' || value === 'denied' ? value : null;
    }

    function activate() {
      if (!settings.enabled || active) {
        return;
      }
      if (settings.provider === 'yandex-metrika') {
        callAdapter('initMetrika', settings.metrikaId);
      }
      active = true;
      debugLog('provider activated: ' + settings.provider);
    }

    function acceptConsent() {
      callAdapter('setConsent', 'granted');
      callAdapter('hideConsent');
      activate();
    }

    function declineConsent() {
      callAdapter('setConsent', 'denied');
      callAdapter('hideConsent');
      active = false;
      debugLog('consent declined');
    }

    function resetConsent() {
      callAdapter('removeConsent');
      callAdapter('hideConsent');
      active = false;
    }

    function init() {
      if (!settings.enabled) {
        return;
      }

      if (settings.requireConsent) {
        const consent = readConsent();
        if (consent === 'granted') {
          activate();
        } else if (consent === null) {
          callAdapter('showConsent', {
            accept: acceptConsent,
            decline: declineConsent
          });
        }
      } else {
        activate();
      }
    }

    function track(eventName) {
      if (!settings.enabled || !active || !isAllowedEvent(eventName)) {
        return false;
      }

      if (settings.provider === 'yandex-metrika') {
        callAdapter('sendMetrika', settings.metrikaId, eventName);
        debugLog('event: ' + eventName);
        return true;
      }

      if (settings.provider === 'endpoint') {
        const payload = buildEventPayload(eventName);
        if (!payload) {
          return false;
        }
        callAdapter('sendEndpoint', settings.endpoint, payload);
        debugLog('event: ' + eventName);
        return true;
      }

      return false;
    }

    return {
      init: init,
      track: track,
      isEnabled: function () { return settings.enabled; },
      getConsent: readConsent,
      resetConsent: resetConsent
    };
  }

  /* ------------------------------------------------------------------ */
  /* Браузерные адаптеры                                                 */
  /* ------------------------------------------------------------------ */

  function makeElement(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function buildConsentBanner(doc, provider, handlers) {
    const banner = makeElement(doc, 'div', 'consent-banner');
    banner.id = 'analytics-consent';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Согласие на использование аналитики');

    const inner = makeElement(doc, 'div', 'consent-inner');
    const copy = makeElement(doc, 'div', 'consent-copy');
    copy.appendChild(makeElement(doc, 'p', 'consent-title', 'Помогите сделать калькулятор удобнее'));

    const text =
      provider === 'yandex-metrika'
        ? 'Чтобы понимать, какие разделы калькулятора полезны, мы хотим подключить Яндекс Метрику. Счётчик обрабатывает технические данные: IP-адрес, cookie, сведения о браузере и странице. Суммы, ставки, маржа и названия объектов в аналитику не передаются. Без вашего согласия счётчик не загружается.'
        : 'Чтобы понимать, какие разделы калькулятора полезны, мы хотим отправлять обезличенные события на наш сервер. Передаётся только название действия, например «расчёт сохранён». Суммы, ставки, маржа и названия объектов не передаются. Без вашего согласия события не отправляются.';

    copy.appendChild(makeElement(doc, 'p', 'consent-text', text));

    const link = makeElement(doc, 'a', 'consent-link', 'Как обрабатываются данные');
    link.href = '#privacy';
    copy.appendChild(link);

    const actions = makeElement(doc, 'div', 'consent-actions');

    const declineButton = makeElement(doc, 'button', 'btn btn-secondary btn-small', 'Только необходимые');
    declineButton.type = 'button';
    declineButton.addEventListener('click', function () {
      if (handlers && typeof handlers.decline === 'function') {
        handlers.decline();
      }
    });

    const acceptButton = makeElement(doc, 'button', 'btn btn-primary btn-small', 'Разрешить аналитику');
    acceptButton.type = 'button';
    acceptButton.addEventListener('click', function () {
      if (handlers && typeof handlers.accept === 'function') {
        handlers.accept();
      }
    });

    actions.appendChild(declineButton);
    actions.appendChild(acceptButton);

    inner.appendChild(copy);
    inner.appendChild(actions);
    banner.appendChild(inner);

    return banner;
  }

  function init(config) {
    const doc = root && root.document ? root.document : null;
    let banner = null;

    function storageCall(method, args) {
      try {
        if (!root || !root.localStorage) {
          return null;
        }
        return root.localStorage[method].apply(root.localStorage, args);
      } catch (error) {
        return null;
      }
    }

    function removeBanner() {
      if (banner && banner.parentNode) {
        banner.parentNode.removeChild(banner);
      }
      banner = null;
      if (doc && doc.body && doc.body.classList) {
        doc.body.classList.remove('has-consent-banner');
      }
    }

    function initMetrika(id) {
      if (!doc) {
        return;
      }

      if (typeof root.ym !== 'function') {
        root.ym = function () {
          (root.ym.a = root.ym.a || []).push(arguments);
        };
        root.ym.l = Date.now();

        const script = doc.createElement('script');
        script.async = true;
        script.src = YANDEX_SCRIPT_URL;
        script.setAttribute('data-cleaning-analytics', 'yandex-metrika');
        (doc.head || doc.documentElement).appendChild(script);
      }

      root.ym(id, 'init', {
        clickmap: YANDEX_SETTINGS.clickmap,
        trackLinks: YANDEX_SETTINGS.trackLinks,
        accurateTrackBounce: YANDEX_SETTINGS.accurateTrackBounce,
        webvisor: YANDEX_SETTINGS.webvisor,
        trackHash: YANDEX_SETTINGS.trackHash
      });
    }

    function sendMetrika(id, eventName) {
      if (root && typeof root.ym === 'function') {
        root.ym(id, 'reachGoal', eventName);
      }
    }

    function sendEndpoint(endpoint, payload) {
      if (!root || typeof root.fetch !== 'function') {
        return;
      }

      try {
        const request = root.fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          mode: 'cors',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          keepalive: true
        });
        if (request && typeof request.catch === 'function') {
          request.catch(function () { /* аналитика не должна ломать интерфейс */ });
        }
      } catch (error) {
        /* игнорируем */
      }
    }

    const settings = normalizeConfig(config);

    const adapters = {
      getConsent: function () {
        return storageCall('getItem', [CONSENT_KEY]);
      },
      setConsent: function (value) {
        storageCall('setItem', [CONSENT_KEY, value]);
      },
      removeConsent: function () {
        storageCall('removeItem', [CONSENT_KEY]);
      },
      showConsent: function (handlers) {
        if (!doc || !doc.body) {
          return;
        }
        removeBanner();
        banner = buildConsentBanner(doc, settings.provider, handlers);
        doc.body.appendChild(banner);
        if (doc.body.classList) {
          doc.body.classList.add('has-consent-banner');
        }
      },
      hideConsent: removeBanner,
      initMetrika: initMetrika,
      sendMetrika: sendMetrika,
      sendEndpoint: sendEndpoint
    };

    const controller = createController(config, adapters);
    controller.init();
    return controller;
  }

  return {
    EVENTS: EVENTS,
    CONSENT_KEY: CONSENT_KEY,
    isAllowedEvent: isAllowedEvent,
    buildEventPayload: buildEventPayload,
    normalizeConfig: normalizeConfig,
    createController: createController,
    init: init
  };
});
