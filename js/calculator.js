/*
 * Калькулятор себестоимости клининга — чистые функции расчёта и проверки.
 * Модуль не зависит от DOM и работает как в браузере, так и в Node.js (для тестов).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CleaningCalculator = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FIELD_KEYS = Object.freeze([
    'area',
    'cleanings',
    'productivity',
    'hourlyRate',
    'consumables',
    'transport',
    'other',
    'margin'
  ]);

  const COST_KEYS = Object.freeze(['labor', 'consumables', 'transport', 'other']);

  const FORM_ERROR_KEY = '_form';

  const EXAMPLE_INPUTS = Object.freeze({
    area: 1000,
    cleanings: 20,
    productivity: 200,
    hourlyRate: 400,
    consumables: 6000,
    transport: 4000,
    other: 0,
    margin: 20
  });

  /*
   * Верхние границы не изменяют формулы, а защищают интерфейс от заведомо
   * нереалистичных значений и переполнения чисел. Ноль допустим для всех
   * денежных полей и маржи; площадь, количество уборок и производительность
   * должны быть строго больше нуля. Маржа должна быть меньше 100%.
   */
  const RULES = Object.freeze({
    area: { min: 0, exclusiveMin: true, max: 10000000 },
    cleanings: { min: 0, exclusiveMin: true, max: 1000, integer: true },
    productivity: { min: 0, exclusiveMin: true, max: 1000000 },
    hourlyRate: { min: 0, max: 100000000 },
    consumables: { min: 0, max: 10000000000 },
    transport: { min: 0, max: 10000000000 },
    other: { min: 0, max: 10000000000 },
    margin: { min: 0, exclusiveMax: 100 }
  });

  const MESSAGES = Object.freeze({
    area: {
      empty: 'Укажите площадь объекта.',
      invalid: 'Введите площадь числом.',
      min: 'Площадь должна быть больше 0.',
      max: 'Слишком большая площадь. Укажите значение не более 10 000 000 м².'
    },
    cleanings: {
      empty: 'Укажите количество уборок в месяц.',
      invalid: 'Введите количество уборок числом.',
      min: 'Количество уборок должно быть больше 0.',
      integer: 'Количество уборок должно быть целым числом.',
      max: 'Слишком много уборок. Укажите не более 1 000 в месяц.'
    },
    productivity: {
      empty: 'Укажите производительность.',
      invalid: 'Введите производительность числом.',
      min: 'Производительность должна быть больше 0.',
      max: 'Слишком большая производительность. Укажите значение не более 1 000 000 м²/чел.-ч.'
    },
    hourlyRate: {
      empty: 'Укажите стоимость человеко-часа.',
      invalid: 'Введите стоимость числом.',
      min: 'Стоимость человеко-часа не может быть отрицательной.',
      max: 'Слишком большая стоимость человеко-часа.'
    },
    consumables: {
      empty: 'Укажите расходники в месяц (если их нет — 0).',
      invalid: 'Введите сумму числом.',
      min: 'Расходы на расходники не могут быть отрицательными.',
      max: 'Слишком большая сумма расходников.'
    },
    transport: {
      empty: 'Укажите транспортные расходы в месяц (если их нет — 0).',
      invalid: 'Введите сумму числом.',
      min: 'Транспортные расходы не могут быть отрицательными.',
      max: 'Слишком большая сумма транспортных расходов.'
    },
    other: {
      empty: 'Укажите прочие расходы в месяц (если их нет — 0).',
      invalid: 'Введите сумму числом.',
      min: 'Прочие расходы не могут быть отрицательными.',
      max: 'Слишком большая сумма прочих расходов.'
    },
    margin: {
      empty: 'Укажите целевую маржу.',
      invalid: 'Введите маржу числом.',
      min: 'Маржа не может быть отрицательной.',
      max: 'Маржа должна быть меньше 100%.'
    }
  });

  /**
   * Разбирает число из числа или строки.
   * Поддерживает запятую как десятичный разделитель и пробелы в разрядах:
   * "1 000,5" -> 1000.5.
   *
   * @param {number|string} value
   * @returns {{empty: boolean, valid: boolean, value: number}}
   */
  function parseRaw(value) {
    if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        return { empty: false, valid: true, value: value };
      }
      return { empty: false, valid: false, value: NaN };
    }

    if (value === null || value === undefined) {
      return { empty: true, valid: false, value: NaN };
    }

    let text = String(value).trim();
    if (text === '') {
      return { empty: true, valid: false, value: NaN };
    }

    // \s в JavaScript включает обычный пробел, NBSP, узкий NBSP и табуляцию.
    text = text.replace(/\s+/g, '').replace(/,/g, '.');

    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) {
      return { empty: false, valid: false, value: NaN };
    }

    const number = Number(text);
    if (!Number.isFinite(number)) {
      return { empty: false, valid: false, value: NaN };
    }

    return { empty: false, valid: true, value: number === 0 ? 0 : number };
  }

  /**
   * Публичный парсер: возвращает число или NaN.
   *
   * @param {number|string} value
   * @returns {number}
   */
  function parseNumber(value) {
    const parsed = parseRaw(value);
    return parsed.valid ? parsed.value : NaN;
  }

  function validateField(key, rawValue) {
    const parsed = parseRaw(rawValue);
    const messages = MESSAGES[key];
    const rule = RULES[key];

    if (parsed.empty) {
      return { value: NaN, error: messages.empty };
    }
    if (!parsed.valid) {
      return { value: NaN, error: messages.invalid };
    }

    const value = parsed.value;

    if (rule.exclusiveMin && value <= rule.min) {
      return { value: value, error: messages.min };
    }
    if (!rule.exclusiveMin && typeof rule.min === 'number' && value < rule.min) {
      return { value: value, error: messages.min };
    }
    if (rule.integer && !Number.isInteger(value)) {
      return { value: value, error: messages.integer };
    }
    if (rule.exclusiveMax && value >= rule.exclusiveMax) {
      return { value: value, error: messages.max };
    }
    if (typeof rule.max === 'number' && value > rule.max) {
      return { value: value, error: messages.max };
    }

    return { value: value, error: null };
  }

  /**
   * Проверяет входные данные.
   *
   * @param {Object} raw - строки из формы или числа.
   * @returns {{valid: boolean, values: Object, errors: Object}}
   */
  function validateInputs(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const values = {};
    const errors = {};

    FIELD_KEYS.forEach(function (key) {
      const checked = validateField(key, source[key]);
      if (checked.error) {
        errors[key] = checked.error;
      } else {
        values[key] = checked.value;
      }
    });

    return {
      valid: Object.keys(errors).length === 0,
      values: values,
      errors: errors
    };
  }

  function computeMetrics(values) {
    const hoursPerCleaning = values.area / values.productivity;
    const hoursPerMonth = hoursPerCleaning * values.cleanings;
    const laborCost = hoursPerMonth * values.hourlyRate;

    const costs = {
      labor: laborCost,
      consumables: values.consumables,
      transport: values.transport,
      other: values.other
    };

    const totalCost = costs.labor + costs.consumables + costs.transport + costs.other;

    // Маржа всегда меньше 100%, поэтому знаменатель строго больше нуля.
    const marginRate = values.margin / 100;
    const pricePerMonth = totalCost / (1 - marginRate);
    const profitPerMonth = pricePerMonth - totalCost;

    const pricePerCleaning = pricePerMonth / values.cleanings;
    const costPerCleaning = totalCost / values.cleanings;
    const profitPerCleaning = profitPerMonth / values.cleanings;

    const finiteValues = [
      hoursPerCleaning,
      hoursPerMonth,
      laborCost,
      totalCost,
      pricePerMonth,
      profitPerMonth,
      pricePerCleaning,
      costPerCleaning,
      profitPerCleaning
    ];

    if (!finiteValues.every(Number.isFinite)) {
      return null;
    }

    const shares = { labor: 0, consumables: 0, transport: 0, other: 0 };
    if (totalCost > 0) {
      COST_KEYS.forEach(function (key) {
        shares[key] = (costs[key] / totalCost) * 100;
      });
    }

    return {
      hoursPerCleaning: hoursPerCleaning,
      hoursPerMonth: hoursPerMonth,
      laborCost: laborCost,
      totalCost: totalCost,
      pricePerMonth: pricePerMonth,
      profitPerMonth: profitPerMonth,
      pricePerCleaning: pricePerCleaning,
      costPerCleaning: costPerCleaning,
      profitPerCleaning: profitPerCleaning,
      costs: costs,
      shares: shares
    };
  }

  /**
   * Выполняет полный расчёт.
   * При ошибках metrics === null, а errors содержит сообщения по полям
   * (или по ключу _form для общего переполнения).
   *
   * @param {Object} raw
   * @returns {{valid: boolean, values: Object, errors: Object, metrics: Object|null}}
   */
  function calculate(raw) {
    const checked = validateInputs(raw);
    if (!checked.valid) {
      return {
        valid: false,
        values: checked.values,
        errors: checked.errors,
        metrics: null
      };
    }

    const metrics = computeMetrics(checked.values);
    if (!metrics) {
      const errors = {};
      errors[FORM_ERROR_KEY] = 'Слишком большие значения — уменьшите их, чтобы получить корректный результат.';
      return {
        valid: false,
        values: checked.values,
        errors: errors,
        metrics: null
      };
    }

    return {
      valid: true,
      values: checked.values,
      errors: {},
      metrics: metrics
    };
  }

  return {
    FIELD_KEYS: FIELD_KEYS,
    COST_KEYS: COST_KEYS,
    FORM_ERROR_KEY: FORM_ERROR_KEY,
    EXAMPLE_INPUTS: EXAMPLE_INPUTS,
    RULES: RULES,
    parseNumber: parseNumber,
    validateInputs: validateInputs,
    calculate: calculate
  };
});
