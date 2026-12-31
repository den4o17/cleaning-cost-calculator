/*
 * Хранилище сохранённых расчётов в localStorage.
 * Хранит только параметры и название расчёта; результаты всегда пересчитываются.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CleaningStorage = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STORAGE_KEY = 'cleaning-cost-calculator:saved:v1';
  const MAX_ITEMS = 50;
  const RECORD_VERSION = 1;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function createId() {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return 'calc-' + globalThis.crypto.randomUUID();
    }
    return 'calc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isRecord(item) {
    return (
      isPlainObject(item) &&
      typeof item.id === 'string' &&
      item.id.length > 0 &&
      typeof item.name === 'string' &&
      isPlainObject(item.inputs) &&
      typeof item.createdAt === 'string' &&
      typeof item.updatedAt === 'string'
    );
  }

  /**
   * Создаёт хранилище поверх переданного объекта Storage-подобного интерфейса.
   * Можно передать null — тогда все операции вернут ошибку unavailable.
   *
   * @param {Storage|null} storage
   * @param {Object} [options]
   * @param {string} [options.key]
   * @param {number} [options.maxItems]
   * @param {Function} [options.now] - возвращает Date
   * @param {Function} [options.generateId]
   */
  function createStore(storage, options) {
    const config = options || {};
    const key = config.key || STORAGE_KEY;
    const maxItems = typeof config.maxItems === 'number' && config.maxItems > 0 ? Math.floor(config.maxItems) : MAX_ITEMS;
    const now = typeof config.now === 'function' ? config.now : function () { return new Date(); };
    const generateId = typeof config.generateId === 'function' ? config.generateId : createId;

    function timestamp() {
      const value = now();
      const date = value instanceof Date ? value : new Date(value);
      return date.toISOString();
    }

    function readAll() {
      if (!storage) {
        return { ok: false, items: [], error: 'unavailable' };
      }

      let raw;
      try {
        raw = storage.getItem(key);
      } catch (error) {
        return { ok: false, items: [], error: 'unavailable' };
      }

      if (raw === null || raw === undefined || raw === '') {
        return { ok: true, items: [] };
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        return { ok: false, items: [], error: 'corrupt' };
      }

      // Поддерживаем и объект с версией, и просто массив записей.
      const list = Array.isArray(parsed)
        ? parsed
        : (isPlainObject(parsed) && Array.isArray(parsed.items) ? parsed.items : null);

      if (!list) {
        return { ok: false, items: [], error: 'corrupt' };
      }

      const items = list.filter(isRecord).map(clone);
      return { ok: true, items: items };
    }

    function writeAll(items) {
      if (!storage) {
        return { ok: false, error: 'unavailable' };
      }

      const payload = JSON.stringify({ version: RECORD_VERSION, items: items });

      try {
        storage.setItem(key, payload);
      } catch (error) {
        const name = error && error.name ? String(error.name) : '';
        const message = error && error.message ? String(error.message) : '';
        const isQuota = /quota/i.test(name) || /quota/i.test(message);
        return { ok: false, error: isQuota ? 'quota' : 'unavailable' };
      }

      return { ok: true };
    }

    /**
     * Возвращает все сохранённые расчёты (новые сверху).
     * @returns {{ok: boolean, items: Array, error?: string}}
     */
    function getAll() {
      return readAll();
    }

    /**
     * Создаёт новую запись или обновляет существующую, если передан известный id.
     *
     * @param {{id?: string, name?: string, inputs: Object}} input
     * @returns {{ok: boolean, item?: Object, items?: Array, created?: boolean, error?: string}}
     */
    function save(input) {
      const data = isPlainObject(input) ? input : {};
      const listResult = readAll();
      if (!listResult.ok) {
        return { ok: false, error: listResult.error, items: [] };
      }

      const items = listResult.items;
      const time = timestamp();
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      const inputs = isPlainObject(data.inputs) ? clone(data.inputs) : {};

      if (typeof data.id === 'string' && data.id) {
        const index = items.findIndex(function (item) { return item.id === data.id; });
        if (index !== -1) {
          const updated = {
            id: items[index].id,
            name: name,
            inputs: inputs,
            createdAt: items[index].createdAt,
            updatedAt: time
          };
          items[index] = updated;

          const written = writeAll(items);
          if (!written.ok) {
            return { ok: false, error: written.error, items: [] };
          }

          return { ok: true, item: clone(updated), items: clone(items), created: false };
        }
      }

      if (items.length >= maxItems) {
        return { ok: false, error: 'limit', items: clone(items) };
      }

      const record = {
        id: generateId(),
        name: name,
        inputs: inputs,
        createdAt: time,
        updatedAt: time
      };

      const nextItems = [record].concat(items);
      const written = writeAll(nextItems);
      if (!written.ok) {
        return { ok: false, error: written.error, items: [] };
      }

      return { ok: true, item: clone(record), items: clone(nextItems), created: true };
    }

    /**
     * Удаляет запись по id.
     * @param {string} id
     * @returns {{ok: boolean, items: Array, removed?: boolean, error?: string}}
     */
    function remove(id) {
      const listResult = readAll();
      if (!listResult.ok) {
        return { ok: false, error: listResult.error, items: [] };
      }

      const nextItems = listResult.items.filter(function (item) { return item.id !== id; });
      const written = writeAll(nextItems);
      if (!written.ok) {
        return { ok: false, error: written.error, items: [] };
      }

      return {
        ok: true,
        items: clone(nextItems),
        removed: nextItems.length !== listResult.items.length
      };
    }

    /**
     * Полностью очищает список сохранённых расчётов.
     * @returns {{ok: boolean, items?: Array, error?: string}}
     */
    function clear() {
      const written = writeAll([]);
      if (!written.ok) {
        return { ok: false, error: written.error };
      }
      return { ok: true, items: [] };
    }

    return {
      key: key,
      maxItems: maxItems,
      getAll: getAll,
      save: save,
      remove: remove,
      clear: clear
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    MAX_ITEMS: MAX_ITEMS,
    RECORD_VERSION: RECORD_VERSION,
    createStore: createStore,
    createId: createId
  };
});
