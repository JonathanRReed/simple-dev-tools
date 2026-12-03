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
