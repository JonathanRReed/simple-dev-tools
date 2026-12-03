import { expect, test } from 'bun:test';
import Ajv from 'ajv';
import { generateTypesFromJsonSchema, generateTypesFromOpenAPI, generateZodFromOpenAPI } from '../../src/lib/schema-types';

test('OpenAPI 3.0 nullable: true makes the TypeScript and Zod types nullable', () => {
  const spec = { openapi: '3.0.3', components: { schemas: {
    MaybeName: { type: 'string', nullable: true },
    Thing: { type: 'object', properties: { n: { type: 'integer', nullable: true } }, required: ['n'] },
    Plain: { type: 'string' },
  } } };
  const ts = generateTypesFromOpenAPI(spec);
  expect(ts).toContain('export type MaybeName = string | null;');
  expect(ts).toContain('"n": number | null;');
  expect(ts).toContain('export type Plain = string;');
  const zod = generateZodFromOpenAPI(spec);
  expect(zod).toContain('export const MaybeNameSchema = z.string().nullable();');
  expect(zod).toContain('"n": z.number().int().nullable()');
  expect(zod).toContain('export const PlainSchema = z.string();');
});

test('a plain object schema is an open object, as Ajv treats it', () => {
  const ajv = new Ajv();
  expect(ajv.validate({ type: 'object' }, { any: 1 })).toBe(true);
  expect(generateTypesFromJsonSchema({ type: 'object' })).toBe('export type Root = Record<string, unknown>;');
  expect(ajv.validate({ type: 'object', additionalProperties: false }, { any: 1 })).toBe(false);
  expect(generateTypesFromJsonSchema({ type: 'object', additionalProperties: false })).toBe('export type Root = Record<string, never>;');
});
