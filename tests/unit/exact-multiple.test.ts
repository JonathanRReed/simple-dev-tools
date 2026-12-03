import { expect, test } from 'bun:test';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020';
import { exactValidationStatus, isExactMultiple, parseJsonExact, toAjvInput, withExactMultipleOf } from '../../src/lib/exact-number';

test('Ajv on its own gets decimal multipleOf wrong', () => {
  expect(new Ajv().validate({ type: 'number', multipleOf: 0.1 }, 0.3)).toBe(false);
});

test('decimal multipleOf is decided in exact decimal arithmetic', () => {
  const cases: Array<[number, number, boolean]> = [
    [0.3, 0.1, true], [3e-8, 1e-8, true], [4.35, 0.05, true], [0.7, 0.1, true], [10, 2.5, true],
    [0.35, 0.1, false], [1.0000000001, 1, false], [7, 2, false], [0, 0.1, true], [-0.3, 0.1, true],
    [1e21, 1e20, true], [123.456, 0.001, true], [123.4565, 0.001, false],
  ];
  for (const [data, divisor, expected] of cases) {
    expect(isExactMultiple(data, divisor)).toBe(expected);
    for (const ajv of [new Ajv({ allErrors: true, strict: false }), new Ajv2020({ allErrors: true, strict: false })]) {
      withExactMultipleOf(ajv);
      const validate = ajv.compile({ type: 'number', multipleOf: divisor });
      expect(validate(data)).toBe(expected);
      if (!expected) expect(validate.errors?.[0]).toMatchObject({ keyword: 'multipleOf', params: { multipleOf: divisor } });
    }
  }
});

test('nested multipleOf works inside objects, arrays and combinators', () => {
  const ajv = withExactMultipleOf(new Ajv({ allErrors: true, strict: false }));
  const schema = { type: 'object', properties: { price: { multipleOf: 0.01 }, steps: { type: 'array', items: { anyOf: [{ multipleOf: 0.3 }, { type: 'string' }] } } } };
  expect(ajv.validate(schema, { price: 19.99, steps: [0.6, 'x', 0.9] })).toBe(true);
  expect(ajv.validate(schema, { price: 19.995, steps: [0.6] })).toBe(false);
  expect(ajv.errors?.[0]).toMatchObject({ instancePath: '/price', keyword: 'multipleOf' });
});

test('these cases are decidable, so the studio no longer reports them as uncertain or failed', () => {
  const schema = parseJsonExact('{"type":"number","multipleOf":0.1}');
  const data = parseJsonExact('0.3');
  expect(exactValidationStatus(schema, data)).toEqual({ exact: true });
  const ajv = withExactMultipleOf(new Ajv({ strict: false }));
  expect(ajv.validate(toAjvInput(schema).value as object, toAjvInput(data).value)).toBe(true);
});

test('multipleOf reads a large integer from its original digits, not the shorter text JavaScript prints', () => {
  // 2^63 prints as 9223372036854776000, which 5 divides; 9223372036854775808 is not a multiple of 5.
  const schema = parseJsonExact('{"multipleOf":5}');
  const data = parseJsonExact('9223372036854775808');
  expect(exactValidationStatus(schema, data)).toEqual({ exact: true });
  const input = toAjvInput(data);
  const ajv = withExactMultipleOf(new Ajv({ strict: false }), input.texts);
  expect(ajv.validate(toAjvInput(schema).value as object, input.value)).toBe(false);
  // The same Number written the way JavaScript prints it is a multiple of 5.
  const printed = toAjvInput(parseJsonExact('9223372036854776000'));
  expect(withExactMultipleOf(new Ajv({ strict: false }), printed.texts).validate({ multipleOf: 5 }, printed.value)).toBe(true);
  // Nested values are found by their path.
  const nested = toAjvInput(parseJsonExact('{"a/b":[9223372036854775808]}'));
  const nestedAjv = withExactMultipleOf(new Ajv({ strict: false }), nested.texts);
  expect(nestedAjv.validate({ properties: { 'a/b': { items: { multipleOf: 5 } } } }, nested.value)).toBe(false);
  expect(isExactMultiple(2 ** 63, 5, '9223372036854775808')).toBe(false);
});

test('without the original digits, a large integer under multipleOf is reported as uncertain', () => {
  const schema = parseJsonExact('{"multipleOf":5}');
  expect(exactValidationStatus(schema, parseJsonExact('9223372036854775808'), { texts: false })).toMatchObject({ exact: false });
  expect(exactValidationStatus(schema, parseJsonExact('10'), { texts: false })).toEqual({ exact: true });
});
