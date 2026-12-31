'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Calc = require('../js/calculator.js');

function approximately(actual, expected, epsilon = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    'ожидалось ' + expected + ', получено ' + actual
  );
}

test('контрольный пример: офис 1000 м², 200 м²/ч, 20 уборок, 400 ₽/ч, маржа 20%', () => {
  const result = Calc.calculate(Calc.EXAMPLE_INPUTS);

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.values, Calc.EXAMPLE_INPUTS);

  const m = result.metrics;
  assert.equal(m.hoursPerCleaning, 5);
  assert.equal(m.hoursPerMonth, 100);
  assert.equal(m.laborCost, 40000);
  assert.equal(m.totalCost, 50000);
  assert.equal(m.pricePerMonth, 62500);
  assert.equal(m.profitPerMonth, 12500);
  assert.equal(m.pricePerCleaning, 3125);
  assert.equal(m.costPerCleaning, 2500);
  assert.equal(m.profitPerCleaning, 625);
  assert.deepEqual(m.costs, {
    labor: 40000,
    consumables: 6000,
    transport: 4000,
    other: 0
  });
  assert.deepEqual(m.shares, {
    labor: 80,
    consumables: 12,
    transport: 8,
    other: 0
  });
});

test('пример работает и со строковыми значениями формы', () => {
  const raw = {
    area: '1000',
    cleanings: '20',
    productivity: '200',
    hourlyRate: '400',
    consumables: '6000',
    transport: '4000',
    other: '0',
    margin: '20'
  };
  const result = Calc.calculate(raw);

  assert.equal(result.valid, true);
  assert.equal(result.metrics.totalCost, 50000);
  assert.equal(result.metrics.pricePerMonth, 62500);
  assert.equal(result.metrics.profitPerMonth, 12500);
  // Исходный объект не мутируется.
  assert.equal(raw.area, '1000');
});

test('парсер понимает запятую, пробелы и неразрывные пробелы', () => {
  assert.equal(Calc.parseNumber('1 000'), 1000);
  assert.equal(Calc.parseNumber('1\u00A0000\u202F000'), 1000000);
  assert.equal(Calc.parseNumber('12,5'), 12.5);
  assert.equal(Calc.parseNumber(' 0,75 '), 0.75);
  assert.equal(Calc.parseNumber('1000.25'), 1000.25);
  assert.equal(Calc.parseNumber('0'), 0);
  assert.ok(Number.isNaN(Calc.parseNumber('')));
  assert.ok(Number.isNaN(Calc.parseNumber('   ')));
  assert.ok(Number.isNaN(Calc.parseNumber('abc')));
  assert.ok(Number.isNaN(Calc.parseNumber('1,2,3')));
  assert.ok(Number.isNaN(Calc.parseNumber('1e3')));
  assert.ok(Number.isNaN(Calc.parseNumber(null)));
  assert.ok(Number.isNaN(Calc.parseNumber(Infinity)));
  assert.ok(Number.isNaN(Calc.parseNumber(NaN)));
});

test('строковые суммы с запятой и пробелами корректно участвуют в расчёте', () => {
  const result = Calc.calculate({
    area: '1 000',
    cleanings: '20',
    productivity: '200',
    hourlyRate: '400',
    consumables: '6 000,50',
    transport: '4\u00A0000',
    other: '0,25',
    margin: '20'
  });

  assert.equal(result.valid, true);
  assert.equal(result.values.consumables, 6000.5);
  assert.equal(result.values.transport, 4000);
  assert.equal(result.values.other, 0.25);
  approximately(result.metrics.totalCost, 50000.75);
  approximately(result.metrics.pricePerMonth, 62500.9375);
  approximately(result.metrics.profitPerMonth, 12500.1875);
});

test('маржа 0% допустима: цена равна себестоимости, прибыль равна нулю', () => {
  const result = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { margin: 0 }));

  assert.equal(result.valid, true);
  assert.equal(result.metrics.pricePerMonth, 50000);
  assert.equal(result.metrics.profitPerMonth, 0);
  assert.equal(result.metrics.pricePerCleaning, 2500);
});

test('нулевые денежные расходы допустимы, структура не делится на ноль', () => {
  const result = Calc.calculate({
    area: 500,
    cleanings: 10,
    productivity: 250,
    hourlyRate: 0,
    consumables: 0,
    transport: 0,
    other: 0,
    margin: 30
  });

  assert.equal(result.valid, true);
  assert.equal(result.metrics.totalCost, 0);
  assert.equal(result.metrics.pricePerMonth, 0);
  assert.equal(result.metrics.profitPerMonth, 0);
  assert.equal(result.metrics.pricePerCleaning, 0);
  assert.deepEqual(result.metrics.shares, {
    labor: 0,
    consumables: 0,
    transport: 0,
    other: 0
  });
});

test('маржа считается от цены, а не от себестоимости', () => {
  const result = Calc.calculate({
    area: 100,
    cleanings: 1,
    productivity: 100,
    hourlyRate: 100,
    consumables: 0,
    transport: 0,
    other: 0,
    margin: 75
  });

  assert.equal(result.valid, true);
  assert.equal(result.metrics.totalCost, 100);
  assert.equal(result.metrics.pricePerMonth, 400);
  assert.equal(result.metrics.profitPerMonth, 300);
  assert.equal(result.metrics.profitPerMonth / result.metrics.pricePerMonth, 0.75);
});

test('большая, но допустимая маржа 99,99% не ломает расчёт', () => {
  const result = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { margin: 99.99 }));

  assert.equal(result.valid, true);
  assert.ok(Number.isFinite(result.metrics.pricePerMonth));
  assert.ok(result.metrics.pricePerMonth > result.metrics.totalCost);
  approximately(result.metrics.pricePerMonth, 500000000, 0.01);
});

test('маржа 100% и больше запрещена: деления на ноль нет', () => {
  [100, 100.01, 150, 1000].forEach((margin) => {
    const result = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { margin: margin }));
    assert.equal(result.valid, false, 'маржа ' + margin + ' должна быть отклонена');
    assert.match(result.errors.margin, /меньше 100%/);
    assert.equal(result.metrics, null);
  });
});

test('пустые и нечисловые значения отклоняются с понятными сообщениями', () => {
  const empty = Calc.calculate({});
  assert.equal(empty.valid, false);
  assert.equal(empty.metrics, null);
  Calc.FIELD_KEYS.forEach((key) => {
    assert.ok(empty.errors[key], 'должна быть ошибка для поля ' + key);
  });

  const bad = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { area: 'abc', margin: '20%' }));
  assert.equal(bad.valid, false);
  assert.match(bad.errors.area, /числом/);
  assert.match(bad.errors.margin, /числом/);
});

test('отрицательные значения запрещены для всех полей', () => {
  const cases = {
    area: /больше 0/,
    cleanings: /больше 0/,
    productivity: /больше 0/,
    hourlyRate: /отрицательной/,
    consumables: /отрицательными/,
    transport: /отрицательными/,
    other: /отрицательными/,
    margin: /отрицательной/
  };

  Object.keys(cases).forEach((key) => {
    const raw = Object.assign({}, Calc.EXAMPLE_INPUTS);
    raw[key] = -1;
    const result = Calc.calculate(raw);
    assert.equal(result.valid, false, 'поле ' + key + ' должно отклонять -1');
    assert.match(result.errors[key], cases[key]);
    assert.equal(result.metrics, null);
  });
});

test('нулевая площадь, ноль уборок и нулевая производительность запрещены', () => {
  const zeroArea = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { area: 0 }));
  assert.equal(zeroArea.valid, false);
  assert.match(zeroArea.errors.area, /больше 0/);

  const zeroCleanings = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { cleanings: 0 }));
  assert.equal(zeroCleanings.valid, false);
  assert.match(zeroCleanings.errors.cleanings, /больше 0/);

  const zeroProductivity = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { productivity: 0 }));
  assert.equal(zeroProductivity.valid, false);
  assert.match(zeroProductivity.errors.productivity, /больше 0/);
  assert.equal(zeroProductivity.metrics, null);
});

test('дробное количество уборок отклоняется', () => {
  const result = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, { cleanings: 2.5 }));
  assert.equal(result.valid, false);
  assert.match(result.errors.cleanings, /целым числом/);
});

test('допустимые границы полей проходят проверку', () => {
  const result = Calc.calculate({
    area: 10000000,
    cleanings: 1000,
    productivity: 1000000,
    hourlyRate: 100000000,
    consumables: 10000000000,
    transport: 10000000000,
    other: 10000000000,
    margin: 99.99
  });

  assert.equal(result.valid, true);
  assert.ok(Number.isFinite(result.metrics.totalCost));
  assert.ok(Number.isFinite(result.metrics.pricePerMonth));
});

test('слишком большие значения отклоняются по верхним границам', () => {
  const cases = [
    ['area', 10000000.01, /Слишком большая площадь/],
    ['cleanings', 1001, /Слишком много уборок/],
    ['productivity', 1000000.01, /Слишком большая производительность/],
    ['hourlyRate', 100000001, /Слишком большая стоимость/],
    ['consumables', 10000000001, /Слишком большая сумма расходников/],
    ['transport', 10000000001, /Слишком большая сумма транспортных/],
    ['other', 10000000001, /Слишком большая сумма прочих/]
  ];

  cases.forEach(([key, value, pattern]) => {
    const raw = Object.assign({}, Calc.EXAMPLE_INPUTS);
    raw[key] = value;
    const result = Calc.calculate(raw);
    assert.equal(result.valid, false, 'поле ' + key + ' должно отклонять ' + value);
    assert.match(result.errors[key], pattern);
  });
});

test('переполнение чисел обрабатывается общей ошибкой без Infinity в результате', () => {
  const result = Calc.calculate(Object.assign({}, Calc.EXAMPLE_INPUTS, {
    productivity: 1e-300,
    hourlyRate: 100000000
  }));

  assert.equal(result.valid, false);
  assert.equal(result.metrics, null);
  assert.match(result.errors[Calc.FORM_ERROR_KEY], /Слишком большие значения/);
});

test('некорректный аргумент не приводит к исключению', () => {
  [null, undefined, 'строка', 42, []].forEach((value) => {
    const result = Calc.calculate(value);
    assert.equal(result.valid, false);
    assert.equal(result.metrics, null);
  });
});
