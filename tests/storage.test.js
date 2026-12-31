'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Storage = require('../js/storage.js');

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }

  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }

  setItem(key, value) {
    this.map.set(key, String(value));
  }

  removeItem(key) {
    this.map.delete(key);
  }
}

function fixedClock() {
  let tick = 0;
  return function () {
    tick += 1;
    return new Date(Date.UTC(2026, 0, 1, 10, 0, tick));
  };
}

const inputsA = {
  area: 1000,
  cleanings: 20,
  productivity: 200,
  hourlyRate: 400,
  consumables: 6000,
  transport: 4000,
  other: 0,
  margin: 20
};

const inputsB = {
  area: 600,
  cleanings: 12,
  productivity: 150,
  hourlyRate: 450,
  consumables: 3000,
  transport: 2500,
  other: 1000,
  margin: 25
};

test('пустое хранилище возвращает пустой список', () => {
  const store = Storage.createStore(new MemoryStorage());
  assert.deepEqual(store.getAll(), { ok: true, items: [] });
});

test('сохранение создаёт запись с id, именем, входными данными и датами', () => {
  const backing = new MemoryStorage();
  const store = Storage.createStore(backing, {
    now: fixedClock(),
    generateId: () => 'calc-test-1'
  });

  const saved = store.save({ name: '  Офис на Ленина  ', inputs: inputsA });

  assert.equal(saved.ok, true);
  assert.equal(saved.created, true);
  assert.equal(saved.item.id, 'calc-test-1');
  assert.equal(saved.item.name, 'Офис на Ленина');
  assert.deepEqual(saved.item.inputs, inputsA);
  assert.equal(saved.item.createdAt, '2026-01-01T10:00:01.000Z');
  assert.equal(saved.item.updatedAt, '2026-01-01T10:00:01.000Z');
  assert.equal(saved.items.length, 1);
});

test('несколько расчётов сохраняются, новые показываются первыми', () => {
  let id = 0;
  const store = Storage.createStore(new MemoryStorage(), {
    now: fixedClock(),
    generateId: () => 'calc-' + (++id)
  });

  store.save({ name: 'Офис А', inputs: inputsA });
  store.save({ name: 'Офис Б', inputs: inputsB });
  const third = store.save({ name: 'Офис В', inputs: Object.assign({}, inputsA, { area: 300 }) });

  assert.equal(third.ok, true);
  assert.deepEqual(third.items.map((item) => item.name), ['Офис В', 'Офис Б', 'Офис А']);
  assert.equal(third.items.length, 3);
});

test('сохранение с существующим id обновляет запись, а не создаёт дубликат', () => {
  let id = 0;
  const clock = fixedClock();
  const store = Storage.createStore(new MemoryStorage(), {
    now: clock,
    generateId: () => 'calc-' + (++id)
  });

  const first = store.save({ name: 'Офис А', inputs: inputsA });
  const updatedInputs = Object.assign({}, inputsA, { margin: 30 });
  const updated = store.save({ id: first.item.id, name: 'Офис А (новый)', inputs: updatedInputs });

  assert.equal(updated.ok, true);
  assert.equal(updated.created, false);
  assert.equal(updated.items.length, 1);
  assert.equal(updated.item.id, first.item.id);
  assert.equal(updated.item.name, 'Офис А (новый)');
  assert.deepEqual(updated.item.inputs, updatedInputs);
  assert.equal(updated.item.createdAt, first.item.createdAt);
  assert.notEqual(updated.item.updatedAt, first.item.updatedAt);
});

test('неизвестный id при сохранении создаёт новую запись', () => {
  const store = Storage.createStore(new MemoryStorage(), {
    now: fixedClock(),
    generateId: () => 'calc-new'
  });

  const saved = store.save({ id: 'calc-unknown', name: 'Новый', inputs: inputsA });
  assert.equal(saved.ok, true);
  assert.equal(saved.created, true);
  assert.equal(saved.item.id, 'calc-new');
});

test('данные сохраняются между экземплярами хранилища (имитация перезагрузки)', () => {
  const backing = new MemoryStorage();
  const firstStore = Storage.createStore(backing, { generateId: () => 'calc-persist' });
  firstStore.save({ name: 'Офис А', inputs: inputsA });

  const secondStore = Storage.createStore(backing);
  const loaded = secondStore.getAll();

  assert.equal(loaded.ok, true);
  assert.equal(loaded.items.length, 1);
  assert.equal(loaded.items[0].name, 'Офис А');
  assert.deepEqual(loaded.items[0].inputs, inputsA);
});

test('входные данные клонируются: внешние изменения не портят сохранённое', () => {
  const backing = new MemoryStorage();
  const store = Storage.createStore(backing, { generateId: () => 'calc-clone' });
  const source = Object.assign({}, inputsA);

  const saved = store.save({ name: 'Офис', inputs: source });
  source.area = 999999;
  saved.item.inputs.margin = 1;

  const loaded = store.getAll();
  assert.equal(loaded.items[0].inputs.area, 1000);
  assert.equal(loaded.items[0].inputs.margin, 20);
});

test('удаление убирает запись по id', () => {
  let id = 0;
  const store = Storage.createStore(new MemoryStorage(), { generateId: () => 'calc-' + (++id) });
  const first = store.save({ name: 'Первый', inputs: inputsA });
  const second = store.save({ name: 'Второй', inputs: inputsB });

  const removed = store.remove(first.item.id);
  assert.equal(removed.ok, true);
  assert.equal(removed.removed, true);
  assert.deepEqual(removed.items.map((item) => item.id), [second.item.id]);

  const again = store.remove('calc-missing');
  assert.equal(again.ok, true);
  assert.equal(again.removed, false);
});

test('лимит количества записей соблюдается', () => {
  let id = 0;
  const store = Storage.createStore(new MemoryStorage(), { maxItems: 2, generateId: () => 'calc-' + (++id) });

  store.save({ name: 'Первый', inputs: inputsA });
  store.save({ name: 'Второй', inputs: inputsB });
  const third = store.save({ name: 'Третий', inputs: inputsA });

  assert.equal(third.ok, false);
  assert.equal(third.error, 'limit');
  assert.equal(store.getAll().items.length, 2);
});

test('ошибка переполнения localStorage возвращается как quota', () => {
  class QuotaStorage extends MemoryStorage {
    setItem() {
      const error = new Error('The quota has been exceeded.');
      error.name = 'QuotaExceededError';
      throw error;
    }
  }

  const store = Storage.createStore(new QuotaStorage(), { generateId: () => 'calc-quota' });
  const result = store.save({ name: 'Офис', inputs: inputsA });

  assert.equal(result.ok, false);
  assert.equal(result.error, 'quota');
});

test('недоступное хранилище и исключения чтения обрабатываются безопасно', () => {
  const noStorage = Storage.createStore(null);
  assert.deepEqual(noStorage.getAll(), { ok: false, items: [], error: 'unavailable' });
  assert.equal(noStorage.save({ name: 'Офис', inputs: inputsA }).error, 'unavailable');

  class BrokenStorage {
    getItem() {
      throw new Error('SecurityError');
    }
  }

  const broken = Storage.createStore(new BrokenStorage());
  assert.equal(broken.getAll().ok, false);
  assert.equal(broken.getAll().error, 'unavailable');
  assert.equal(broken.remove('calc-1').ok, false);
});

test('повреждённый JSON не роняет приложение и возвращает corrupt', () => {
  const backing = new MemoryStorage();
  backing.setItem(Storage.STORAGE_KEY, '{не json');
  const store = Storage.createStore(backing);

  const all = store.getAll();
  assert.equal(all.ok, false);
  assert.equal(all.error, 'corrupt');
  assert.deepEqual(all.items, []);

  const saved = store.save({ name: 'Офис', inputs: inputsA });
  assert.equal(saved.ok, false);
  assert.equal(saved.error, 'corrupt');
});

test('некорректные записи внутри валидного JSON отфильтровываются', () => {
  const backing = new MemoryStorage();
  backing.setItem(Storage.STORAGE_KEY, JSON.stringify({
    version: 1,
    items: [
      null,
      { id: '', name: 'Без id', inputs: inputsA, createdAt: 'x', updatedAt: 'x' },
      { id: 'calc-ok', name: 'Валидный', inputs: inputsB, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'calc-bad-inputs', name: 'Плохие данные', inputs: [], createdAt: 'x', updatedAt: 'x' }
    ]
  }));

  const store = Storage.createStore(backing);
  const all = store.getAll();

  assert.equal(all.ok, true);
  assert.equal(all.items.length, 1);
  assert.equal(all.items[0].name, 'Валидный');
});

test('поддерживается старый формат в виде простого массива', () => {
  const backing = new MemoryStorage();
  backing.setItem(Storage.STORAGE_KEY, JSON.stringify([
    { id: 'calc-legacy', name: 'Старый', inputs: inputsA, createdAt: 'x', updatedAt: 'x' }
  ]));

  const all = Storage.createStore(backing).getAll();
  assert.equal(all.ok, true);
  assert.equal(all.items.length, 1);
  assert.equal(all.items[0].id, 'calc-legacy');
});

test('clear очищает все расчёты', () => {
  const store = Storage.createStore(new MemoryStorage(), { generateId: () => 'calc-clear' });
  store.save({ name: 'Офис', inputs: inputsA });

  const cleared = store.clear();
  assert.equal(cleared.ok, true);
  assert.deepEqual(cleared.items, []);
  assert.deepEqual(store.getAll(), { ok: true, items: [] });
});
