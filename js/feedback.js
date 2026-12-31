/*
 * Формирование безопасных ссылок для блока обратной связи.
 * Модуль не зависит от DOM и тестируется в Node.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CleaningFeedback = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_PROMPT = 'Помогите сделать калькулятор лучше: что оказалось непонятным или чего не хватает?';
  const DEFAULT_HINT = 'Напишите нам в удобном канале. Данные расчёта автоматически не прикрепляются.';
  const MAX_TEXT_LENGTH = 240;

  function normalizeTelegramUrl(value) {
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

    if (url.protocol !== 'https:' || url.username || url.password) {
      return null;
    }

    const host = url.hostname.toLowerCase();
    if (host !== 't.me' && host !== 'telegram.me') {
      return null;
    }

    // Разрешаем ссылку на профиль (t.me/username) или приглашение (t.me/+hash).
    if (!/^\/[A-Za-z0-9_+][A-Za-z0-9_+-]*\/?$/.test(url.pathname)) {
      return null;
    }

    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  }

  function normalizeEmail(value) {
    if (typeof value !== 'string') {
      return null;
    }

    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 254) {
      return null;
    }

    // Запрещаем символы, которые могли бы добавить параметры к mailto-ссылке.
    if (/[\s?&#%:/\\,;<>"()\[\]]/.test(trimmed)) {
      return null;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      return null;
    }

    return trimmed;
  }

  function normalizeFormUrl(value) {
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

    if (url.protocol !== 'https:' || url.username || url.password) {
      return null;
    }

    return url.toString();
  }

  function normalizeText(value, fallback) {
    if (typeof value !== 'string') {
      return fallback;
    }

    let text = value.trim();
    if (!text) {
      return fallback;
    }

    if (text.length > MAX_TEXT_LENGTH) {
      text = text.slice(0, MAX_TEXT_LENGTH - 1).replace(/\s+$/, '') + '…';
    }

    return text;
  }

  /**
   * Возвращает данные для блока обратной связи или null, если блок не настроен.
   * Ссылки не содержат и не могут содержать данные расчёта.
   *
   * @param {Object} config
   * @returns {{prompt: string, hint: string, links: Array<{type: string, label: string, href: string, external: boolean}>}|null}
   */
  function buildFeedbackLinks(config) {
    const source = config && typeof config === 'object' ? config : {};

    if (source.enabled !== true) {
      return null;
    }

    const links = [];

    const telegram = normalizeTelegramUrl(source.telegramUrl);
    if (telegram) {
      links.push({
        type: 'telegram',
        label: 'Написать в Telegram',
        href: telegram,
        external: true
      });
    }

    const email = normalizeEmail(source.email);
    if (email) {
      links.push({
        type: 'email',
        label: 'Написать на почту',
        href: 'mailto:' + email,
        external: false
      });
    }

    const form = normalizeFormUrl(source.formUrl);
    if (form) {
      links.push({
        type: 'form',
        label: 'Оставить отзыв',
        href: form,
        external: true
      });
    }

    if (links.length === 0) {
      return null;
    }

    return {
      prompt: normalizeText(source.prompt, DEFAULT_PROMPT),
      hint: normalizeText(source.hint, DEFAULT_HINT),
      links: links
    };
  }

  return {
    DEFAULT_PROMPT: DEFAULT_PROMPT,
    DEFAULT_HINT: DEFAULT_HINT,
    MAX_TEXT_LENGTH: MAX_TEXT_LENGTH,
    normalizeTelegramUrl: normalizeTelegramUrl,
    normalizeEmail: normalizeEmail,
    normalizeFormUrl: normalizeFormUrl,
    buildFeedbackLinks: buildFeedbackLinks
  };
});
