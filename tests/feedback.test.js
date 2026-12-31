'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Feedback = require('../js/feedback.js');

test('по умолчанию блок обратной связи выключен', () => {
  assert.equal(Feedback.buildFeedbackLinks({}), null);
  assert.equal(Feedback.buildFeedbackLinks({ enabled: false, email: 'hello@example.ru' }), null);
  assert.equal(Feedback.buildFeedbackLinks(null), null);
  assert.equal(Feedback.buildFeedbackLinks('строка'), null);
});

test('включённая конфигурация без валидных каналов не показывает блок', () => {
  assert.equal(Feedback.buildFeedbackLinks({ enabled: true }), null);
  assert.equal(Feedback.buildFeedbackLinks({
    enabled: true,
    telegramUrl: 'http://t.me/clean_help',
    email: 'не-почта',
    formUrl: 'http://example.ru/form'
  }), null);
});

test('Telegram-ссылка принимается только для t.me / telegram.me по HTTPS', () => {
  assert.equal(Feedback.normalizeTelegramUrl('https://t.me/clean_help'), 'https://t.me/clean_help');
  assert.equal(Feedback.normalizeTelegramUrl(' https://telegram.me/clean_help/ '), 'https://telegram.me/clean_help');
  assert.equal(Feedback.normalizeTelegramUrl('https://t.me/clean_help?start=calculator#top'), 'https://t.me/clean_help');
  assert.equal(Feedback.normalizeTelegramUrl('https://t.me/+AbCdEf123456'), 'https://t.me/+AbCdEf123456');

  assert.equal(Feedback.normalizeTelegramUrl('http://t.me/clean_help'), null);
  assert.equal(Feedback.normalizeTelegramUrl('https://example.ru/clean_help'), null);
  assert.equal(Feedback.normalizeTelegramUrl('https://t.me.evil.example/clean_help'), null);
  assert.equal(Feedback.normalizeTelegramUrl('https://user:pass@t.me/clean_help'), null);
  assert.equal(Feedback.normalizeTelegramUrl('https://t.me/'), null);
  assert.equal(Feedback.normalizeTelegramUrl('https://t.me/clean_help/123'), null);
  assert.equal(Feedback.normalizeTelegramUrl('javascript:alert(1)'), null);
  assert.equal(Feedback.normalizeTelegramUrl(''), null);
});

test('email проверяется и превращается в mailto без лишних параметров', () => {
  assert.equal(Feedback.normalizeEmail(' hello@example.ru '), 'hello@example.ru');
  assert.equal(Feedback.normalizeEmail('team+calc@clean-company.ru'), 'team+calc@clean-company.ru');

  assert.equal(Feedback.normalizeEmail(''), null);
  assert.equal(Feedback.normalizeEmail('hello'), null);
  assert.equal(Feedback.normalizeEmail('hello@example'), null);
  assert.equal(Feedback.normalizeEmail('hello@example.ru?subject=взлом'), null);
  assert.equal(Feedback.normalizeEmail('hello world@example.ru'), null);
  assert.equal(Feedback.normalizeEmail('a'.repeat(250) + '@example.ru'), null);
});

test('ссылка на форму принимается только по HTTPS', () => {
  assert.equal(Feedback.normalizeFormUrl('https://forms.example.ru/feedback'), 'https://forms.example.ru/feedback');
  assert.equal(Feedback.normalizeFormUrl('https://forms.example.ru/feedback?usp=sharing'), 'https://forms.example.ru/feedback?usp=sharing');
  assert.equal(Feedback.normalizeFormUrl('http://forms.example.ru/feedback'), null);
  assert.equal(Feedback.normalizeFormUrl('https://user:pass@forms.example.ru/feedback'), null);
  assert.equal(Feedback.normalizeFormUrl('javascript:alert(1)'), null);
  assert.equal(Feedback.normalizeFormUrl(''), null);
});

test('блок собирается из Telegram, почты и формы с текстами по умолчанию', () => {
  const result = Feedback.buildFeedbackLinks({
    enabled: true,
    telegramUrl: 'https://t.me/clean_help',
    email: 'hello@example.ru',
    formUrl: 'https://forms.example.ru/feedback'
  });

  assert.equal(result.prompt, Feedback.DEFAULT_PROMPT);
  assert.equal(result.hint, Feedback.DEFAULT_HINT);
  assert.deepEqual(result.links, [
    {
      type: 'telegram',
      label: 'Написать в Telegram',
      href: 'https://t.me/clean_help',
      external: true
    },
    {
      type: 'email',
      label: 'Написать на почту',
      href: 'mailto:hello@example.ru',
      external: false
    },
    {
      type: 'form',
      label: 'Оставить отзыв',
      href: 'https://forms.example.ru/feedback',
      external: true
    }
  ]);
});

test('можно указать только один канал', () => {
  const result = Feedback.buildFeedbackLinks({
    enabled: true,
    email: 'hello@example.ru'
  });

  assert.equal(result.links.length, 1);
  assert.equal(result.links[0].type, 'email');
  assert.equal(result.links[0].href, 'mailto:hello@example.ru');
  assert.equal(result.links[0].external, false);
});

test('свои тексты обрезаются по краям и ограничиваются по длине', () => {
  const custom = Feedback.buildFeedbackLinks({
    enabled: true,
    email: 'hello@example.ru',
    prompt: '  Что улучшить?  ',
    hint: '  Пишите, если нашли ошибку.  '
  });
  assert.equal(custom.prompt, 'Что улучшить?');
  assert.equal(custom.hint, 'Пишите, если нашли ошибку.');

  const long = Feedback.buildFeedbackLinks({
    enabled: true,
    email: 'hello@example.ru',
    prompt: 'а'.repeat(500)
  });
  assert.ok(long.prompt.length <= Feedback.MAX_TEXT_LENGTH);
  assert.ok(long.prompt.endsWith('…'));
});

test('данные расчёта и посторонние поля не попадают в ссылки', () => {
  const result = Feedback.buildFeedbackLinks({
    enabled: true,
    telegramUrl: 'https://t.me/clean_help',
    email: 'hello@example.ru',
    area: 1000,
    name: 'Секретный офис',
    values: { margin: 20 },
    onClick: 'alert(1)'
  });

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes('1000'), false);
  assert.equal(serialized.includes('Секретный офис'), false);
  assert.equal(serialized.includes('alert'), false);
  result.links.forEach((link) => {
    assert.equal(/^https:\/\/t\.me\/clean_help$|^mailto:hello@example\.ru$/.test(link.href), true);
  });
});
