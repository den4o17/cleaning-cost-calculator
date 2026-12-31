'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Analytics = require('../js/analytics.js');

function createHarness(initialConsent) {
  const calls = [];
  let consent = initialConsent === undefined ? null : initialConsent;
  let pendingHandlers = null;

  const adapters = {
    getConsent() {
      return consent;
    },
    setConsent(value) {
      consent = value;
      calls.push(['setConsent', value]);
    },
    removeConsent() {
      consent = null;
      calls.push(['removeConsent']);
    },
    showConsent(handlers) {
      pendingHandlers = handlers;
      calls.push(['showConsent']);
    },
    hideConsent() {
      pendingHandlers = null;
      calls.push(['hideConsent']);
    },
    initMetrika(id) {
      calls.push(['initMetrika', id]);
    },
    sendMetrika() {
      calls.push(['sendMetrika'].concat(Array.from(arguments)));
    },
    sendEndpoint() {
      calls.push(['sendEndpoint'].concat(Array.from(arguments)));
    }
  };

  return {
    calls,
    adapters,
    getConsent: () => consent,
    getPendingHandlers: () => pendingHandlers,
    accept: () => pendingHandlers.accept(),
    decline: () => pendingHandlers.decline()
  };
}

const YANDEX_CONFIG = {
  enabled: true,
  provider: 'yandex-metrika',
  yandexMetrikaId: 12345678
};

const ENDPOINT_CONFIG = {
  enabled: true,
  provider: 'endpoint',
  endpoint: 'https://analytics.example.ru/events'
};

test('разрешены ровно пять событий из технического задания', () => {
  assert.deepEqual(Analytics.EVENTS, [
    'calculation_completed',
    'calculation_saved',
    'print_clicked',
    'share_clicked',
    'comparison_opened'
  ]);
  assert.equal(Object.isFrozen(Analytics.EVENTS), true);
});

test('payload события содержит только имя события', () => {
  Analytics.EVENTS.forEach((eventName) => {
    const payload = Analytics.buildEventPayload(eventName);
    assert.deepEqual(payload, { event: eventName });
    assert.deepEqual(Object.keys(payload), ['event']);
  });

  assert.equal(Analytics.buildEventPayload('unknown_event'), null);
  assert.equal(Analytics.buildEventPayload(''), null);
  assert.equal(Analytics.isAllowedEvent('calculation_completed'), true);
  assert.equal(Analytics.isAllowedEvent('page_view_with_data'), false);
});

test('конфигурация по умолчанию выключена', () => {
  const normalized = Analytics.normalizeConfig({});
  assert.equal(normalized.enabled, false);
  assert.equal(normalized.requireConsent, true);
});

test('включённая аналитика без корректного id или endpoint остаётся выключенной', () => {
  assert.equal(Analytics.normalizeConfig({ enabled: true, provider: 'yandex-metrika', yandexMetrikaId: '' }).enabled, false);
  assert.equal(Analytics.normalizeConfig({ enabled: true, provider: 'yandex-metrika', yandexMetrikaId: 0 }).enabled, false);
  assert.equal(Analytics.normalizeConfig({ enabled: true, provider: 'yandex-metrika', yandexMetrikaId: 'abc' }).enabled, false);
  assert.equal(Analytics.normalizeConfig({ enabled: true, provider: 'endpoint', endpoint: 'http://example.ru/events' }).enabled, false);
  assert.equal(Analytics.normalizeConfig({ enabled: true, provider: 'endpoint', endpoint: 'not-a-url' }).enabled, false);
  assert.equal(Analytics.normalizeConfig({ enabled: true, provider: 'unknown' }).enabled, false);
});

test('корректные конфигурации включаются, id и endpoint нормализуются', () => {
  const yandex = Analytics.normalizeConfig({ enabled: true, provider: 'yandex-metrika', yandexMetrikaId: '12345678' });
  assert.equal(yandex.enabled, true);
  assert.equal(yandex.provider, 'yandex-metrika');
  assert.equal(yandex.metrikaId, 12345678);

  const endpoint = Analytics.normalizeConfig({ enabled: true, provider: 'endpoint', endpoint: ' https://analytics.example.ru/events#fragment ' });
  assert.equal(endpoint.enabled, true);
  assert.equal(endpoint.provider, 'endpoint');
  assert.equal(endpoint.endpoint, 'https://analytics.example.ru/events');
});

test('выключенная аналитика не показывает баннер и не отправляет события', () => {
  const harness = createHarness();
  const controller = Analytics.createController({ enabled: false }, harness.adapters);

  controller.init();
  assert.equal(controller.isEnabled(), false);
  assert.equal(controller.track('share_clicked'), false);
  assert.deepEqual(harness.calls, []);
});

test('без согласия счётчик не загружается, события не отправляются', () => {
  const harness = createHarness(null);
  const controller = Analytics.createController(YANDEX_CONFIG, harness.adapters);

  controller.init();
  assert.deepEqual(harness.calls, [['showConsent']]);
  assert.equal(controller.track('calculation_completed'), false);
  assert.equal(controller.track('calculation_saved'), false);
  assert.equal(harness.calls.some((call) => call[0] === 'initMetrika'), false);
  assert.equal(harness.calls.some((call) => call[0] === 'sendMetrika'), false);
});

test('отказ от аналитики сохраняется, баннер скрывается, загрузки нет', () => {
  const harness = createHarness(null);
  const controller = Analytics.createController(YANDEX_CONFIG, harness.adapters);

  controller.init();
  harness.decline();

  assert.equal(harness.getConsent(), 'denied');
  assert.deepEqual(harness.calls, [['showConsent'], ['setConsent', 'denied'], ['hideConsent']]);
  assert.equal(controller.track('print_clicked'), false);

  // Повторная инициализация с сохранённым отказом: баннер не показывается.
  const repeatHarness = createHarness('denied');
  const repeat = Analytics.createController(YANDEX_CONFIG, repeatHarness.adapters);
  repeat.init();
  assert.deepEqual(repeatHarness.calls, []);
  assert.equal(repeat.track('print_clicked'), false);
});

test('согласие загружает Яндекс Метрику и отправляет только имя цели', () => {
  const harness = createHarness(null);
  const controller = Analytics.createController(YANDEX_CONFIG, harness.adapters);

  controller.init();
  harness.accept();

  assert.equal(harness.getConsent(), 'granted');
  assert.deepEqual(harness.calls.slice(0, 4), [
    ['showConsent'],
    ['setConsent', 'granted'],
    ['hideConsent'],
    ['initMetrika', 12345678]
  ]);

  // Лишние аргументы игнорируются: в счётчик уходит только имя события.
  const sent = controller.track('calculation_saved', { name: 'Секретный офис', total: 50000, margin: 20 });
  assert.equal(sent, true);
  assert.equal(controller.track('share_clicked', { area: 1000, phone: '+7 900 000-00-00' }), true);

  const sends = harness.calls.filter((call) => call[0] === 'sendMetrika');
  assert.deepEqual(sends, [
    ['sendMetrika', 12345678, 'calculation_saved'],
    ['sendMetrika', 12345678, 'share_clicked']
  ]);
});

test('неизвестные события не отправляются даже после согласия', () => {
  const harness = createHarness('granted');
  const controller = Analytics.createController(ENDPOINT_CONFIG, harness.adapters);

  controller.init();
  assert.equal(controller.track('page_view'), false);
  assert.equal(controller.track('calculation_saved_with_values'), false);
  assert.equal(controller.track(null), false);
  assert.equal(controller.track(123), false);
  assert.equal(harness.calls.some((call) => call[0] === 'sendEndpoint'), false);
});

test('endpoint получает только {"event": "..."} без пользовательских данных', () => {
  const server = {};

  // Проверяем именно тот объект, который уходит в sendEndpoint.
  const harness = createHarness('granted');
  const original = harness.adapters.sendEndpoint;
  harness.adapters.sendEndpoint = function (endpoint, payload) {
    server.endpoint = endpoint;
    server.payload = payload;
    return original.apply(this, arguments);
  };

  const controller = Analytics.createController(ENDPOINT_CONFIG, harness.adapters);
  controller.init();

  const ok = controller.track('comparison_opened', {
    name: 'ООО Ромашка',
    values: { area: 1000, hourlyRate: 400 },
    shareUrl: 'https://example.ru/?area=1000'
  });

  assert.equal(ok, true);
  assert.equal(server.endpoint, 'https://analytics.example.ru/events');
  assert.deepEqual(server.payload, { event: 'comparison_opened' });
  assert.deepEqual(Object.keys(server.payload), ['event']);
  assert.equal(JSON.stringify(server.payload).includes('1000'), false);
  assert.equal(JSON.stringify(server.payload).includes('Ромашка'), false);

  // Убедимся, что отправлен ровно один запрос и без лишних аргументов.
  const sends = harness.calls.filter((call) => call[0] === 'sendEndpoint');
  assert.equal(sends.length, 1);
  assert.equal(sends[0].length, 3);
});

test('сохранённое ранее согласие активирует провайдера сразу, без баннера', () => {
  const harness = createHarness('granted');
  const controller = Analytics.createController(YANDEX_CONFIG, harness.adapters);

  controller.init();
  assert.deepEqual(harness.calls, [['initMetrika', 12345678]]);
  assert.equal(controller.track('print_clicked'), true);
  assert.deepEqual(harness.calls[1], ['sendMetrika', 12345678, 'print_clicked']);
});

test('отзыв согласия отключает отправку событий', () => {
  const harness = createHarness('granted');
  const controller = Analytics.createController(ENDPOINT_CONFIG, harness.adapters);

  controller.init();
  assert.equal(controller.track('calculation_completed'), true);

  controller.resetConsent();
  assert.equal(harness.getConsent(), null);
  assert.equal(controller.getConsent(), null);
  assert.equal(controller.track('calculation_completed'), false);
});

test('ошибки адаптеров не выбрасываются наружу', () => {
  const brokenAdapters = {
    getConsent() { throw new Error('storage broken'); },
    setConsent() { throw new Error('storage broken'); },
    removeConsent() { throw new Error('storage broken'); },
    showConsent() { throw new Error('DOM broken'); },
    hideConsent() { throw new Error('DOM broken'); },
    initMetrika() { throw new Error('script blocked'); },
    sendMetrika() { throw new Error('counter blocked'); },
    sendEndpoint() { throw new Error('network down'); }
  };

  const yandex = Analytics.createController(YANDEX_CONFIG, brokenAdapters);
  assert.doesNotThrow(() => yandex.init());
  assert.doesNotThrow(() => yandex.track('print_clicked'));

  const endpoint = Analytics.createController(Object.assign({}, ENDPOINT_CONFIG, { requireConsent: false }), brokenAdapters);
  assert.doesNotThrow(() => endpoint.init());
  assert.doesNotThrow(() => endpoint.track('share_clicked'));
  assert.doesNotThrow(() => endpoint.resetConsent());
});
