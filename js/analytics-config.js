/*
 * Настройки аналитики.
 *
 * По умолчанию внешние счётчики ОТКЛЮЧЕНЫ: enabled: false.
 * Чтобы подключить аналитику, укажите enabled: true и один из провайдеров:
 *
 * 1) Яндекс Метрика:
 *    provider: 'yandex-metrika',
 *    yandexMetrikaId: 12345678
 *
 * 2) Свой HTTPS-эндпоинт (принимает POST с JSON {"event":"имя_события"}):
 *    provider: 'endpoint',
 *    endpoint: 'https://example.ru/api/analytics-event'
 *
 * Перед включением ознакомьтесь с README: нужны согласие посетителя,
 * политика конфиденциальности и соблюдение применимого законодательства.
 * Значения полей, названия объектов и другие данные расчёта не передаются.
 */
window.CLEANING_ANALYTICS_CONFIG = {
  enabled: false,
  provider: 'yandex-metrika',
  yandexMetrikaId: '',
  endpoint: '',
  requireConsent: true,
  debug: false
};
