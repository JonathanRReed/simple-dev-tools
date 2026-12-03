/** TypeScript and Zod generation for Schema & Types Studio. */
import { ExactNumber } from "./exact-number";

/** Emit a TypeScript literal type, widening ExactNumber / non-finite / -0. */
function tsLiteralType(v: unknown): string {
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean" || v === null) return String(v);
  if (v instanceof ExactNumber) return `number /* exact: ${v.literal} */`;
  if (typeof v === "number") {
    if (!Number.isFinite(v) || Object.is(v, -0)) return `number /* exact: ${Object.is(v, -0) ? "-0" : String(v)} */`;
    return String(v);
  }
  return "unknown";
}

/** Emit a Zod literal expression, widening ExactNumber / non-finite / -0. */
function zodLiteralExpr(v: unknown): string {
  if (typeof v === "string") return `z.literal(${JSON.stringify(v)})`;
  if (typeof v === "boolean" || v === null) return `z.literal(${String(v)})`;
  if (v instanceof ExactNumber) return `z.number() /* exact: ${v.literal} */`;
  if (typeof v === "number") {
    if (!Number.isFinite(v) || Object.is(v, -0)) {
      return `z.number() /* exact: ${Object.is(v, -0) ? "-0" : String(v)} */`;
    }
    return `z.literal(${v})`;
  }
  return "z.unknown()";
}

// --- JSON Schema helpers ----
type JSONSchema = any;

// Sanitize a type/identifier name the SAME way for declarations AND $refs so
// that an emitted "FooBar" reference always resolves to an emitted "FooBar"
// declaration.
const sanitizeName = (name: string) => {
  const cleaned = String(name).replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `T_${cleaned}`;
};

// A local ref points inside the current document ("#/..."). Anything else is an
// external/remote ref we can't resolve in-browser.
const isLocalRef = (ref: string) => typeof ref === "string" && ref.startsWith("#/");

const refName = 
  (ref: string) => sanitizeName(ref.split("/").pop() || "Ref");

export const isLikelyJsonSchema = (obj: any): boolean => {
  if (typeof obj === "boolean") return true;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  if (Object.keys(obj).length === 0) return true;
  if (
    obj.$schema ||
    obj.properties ||
    obj.type ||
    obj.$defs ||
    obj.definitions ||
    obj.enum ||
    obj.anyOf ||
    obj.oneOf ||
    obj.allOf ||
    obj.$ref
  )
    return true;
  return false;
};

// Build an optional JSDoc block from a schema's title/description.
const jsDoc = (schema: JSONSchema): string => {
  if (!schema || typeof schema !== "object") return "";
  // Escape any "*/" so a title/description containing it can't terminate the
  // generated comment early (and break the surrounding code).
  const escape = (s: string) => s.replace(/\*\//g, "*\\/");
  const lines: string[] = [];
  if (typeof schema.title === "string" && schema.title.trim()) lines.push(escape(schema.title.trim()));
  if (typeof schema.description === "string" && schema.description.trim()) {
    if (lines.length) lines.push("");
    lines.push(...escape(schema.description.trim()).split("\n"));
  }
  if (!lines.length) return "";
  return `/**\n${lines.map((l) => ` * ${l}`.replace(/\s+$/, "")).join("\n")}\n */\n`;
};

const tsTypeFromSchema = 
  function convertSchemaToType(schema: JSONSchema): string {
    if (schema === false) return "never";
    if (schema === true) return "unknown";
    if (!schema || typeof schema !== "object") return "any";
    // OpenAPI 3.0 marks a nullable schema with nullable: true (ignored next to $ref).
    if (schema.nullable === true && !schema.$ref) {
      const inner = convertSchemaToType({ ...schema, nullable: false });
      return inner === "null" ? inner : `${inner} | null`;
    }
    if (schema.$ref && typeof schema.$ref === "string") {
      // External/remote refs can't be resolved in-browser — emit a safe
      // `unknown` instead of a dangling identifier with no declaration.
      if (!isLocalRef(schema.$ref)) return "unknown /* unresolved external $ref */";
      return refName(schema.$ref);
    }
    if (schema.enum && Array.isArray(schema.enum)) {
      return schema.enum.map((v: any) => tsLiteralType(v)).join(" | ");
    }
    const t = schema.type;
    if (Array.isArray(t)) {
      return t.map((tt) => convertSchemaToType({ ...schema, type: tt })).join(" | ");
    }
    switch (t) {
      case "string":
        return "string";
      case "number":
      case "integer":
        return "number";
      case "boolean":
        return "boolean";
      case "null":
        return "null";
      case "array":
        return `(${convertSchemaToType(schema.items ?? {})})[]`;
      case "object": {
        const props = schema.properties || {};
        const required: string[] = schema.required || [];
        const propTypes = Object.entries(props).map(([, v]: [string, any]) => convertSchemaToType(v));
        const entries = Object.keys(props).map((k, i) => {
          const optional = required.includes(k) ? "" : "?";
          return `  ${JSON.stringify(k)}${optional}: ${propTypes[i]};`;
        });
        const allowAdditional = schema.additionalProperties;
        if (allowAdditional) {
          // The index signature value type must be assignable from EVERY named
          // property value type — AND from `undefined` when any property is
          // optional (an optional `foo?: string` has type `string | undefined`).
          // Otherwise TS rejects the declaration. Use the union of all named
          // property types + the additionalProperties type + `undefined` for
          // optionals (or `any` when additionalProperties === true).
          const hasOptional = Object.keys(props).some((k) => !required.includes(k));
          let ap: string;
          if (allowAdditional === true) {
            ap = "any";
          } else {
            const apType = convertSchemaToType(allowAdditional);
            const parts = Array.from(
              new Set([...propTypes, apType, hasOptional ? "undefined" : ""].filter(Boolean))
            );
            ap = parts.length ? parts.join(" | ") : apType;
          }
          entries.push(`  [k: string]: ${ap};`);
        }
        // With no declared properties, the object is open unless additionalProperties is false.
        if (!entries.length) return schema.additionalProperties === false ? "Record<string, never>" : "Record<string, unknown>";
        return `{\n${entries.join("\n")}\n}`;
      }
      default: {
        if (schema.anyOf) return (schema.anyOf as any[]).map(convertSchemaToType).join(" | ");
        if (schema.oneOf) return (schema.oneOf as any[]).map(convertSchemaToType).join(" | ");
        if (schema.allOf) return (schema.allOf as any[]).map(convertSchemaToType).join(" & ");
        return "any";
      }
    }
  };

// Collect every $ref target referenced anywhere in a schema tree.
const collectRefs = function collectSchemaRefs(node: any, acc: Set<string>) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((n) => collectSchemaRefs(n, acc));
    return;
  }
  if (typeof node.$ref === "string") acc.add(node.$ref);
  for (const key of Object.keys(node)) {
    if (key === "$ref") continue;
    collectSchemaRefs(node[key], acc);
  }
};

// Find a $ref's target definition inside the root document (supports JSON
// Schema definitions/$defs and OpenAPI components.schemas / Swagger 2.0
// definitions). Returns null if it can't be located locally.
const resolveRef = (root: any, ref: string): any => {
  if (!ref.startsWith("#/")) return null;
  const path = ref.slice(2).split("/").map((seg) => seg.replace(/~1/g, "/").replace(/~0/g, "~"));
  let cur: any = root;
  for (const seg of path) {
    if (cur && typeof cur === "object" && seg in cur) cur = cur[seg];
    else return null;
  }
  return cur ?? null;
};

// Gather all named definitions, keyed by their SANITIZED name (so they match
// emitted $ref names). Includes JSON Schema definitions/$defs, OpenAPI
// components.schemas and Swagger 2.0 definitions, plus any LOCAL $ref targets
// we can resolve that weren't already named. External refs are skipped (they
// emit an `unknown` fallback at the use site instead).
const collectNamedDefs = 
  (root: JSONSchema): Record<string, any> => {
    const out: Record<string, any> = {};
    const add = (raw: string, def: any) => {
      if (def == null) return;
      const key = sanitizeName(raw);
      if (!(key in out)) out[key] = def;
    };
    const sources: Record<string, any>[] = [
      root?.definitions,
      root?.$defs,
      root?.components?.schemas,
    ].filter((s): s is Record<string, any> => !!s && typeof s === "object");
    for (const src of sources) {
      for (const [name, def] of Object.entries(src)) add(name, def);
    }

    // Ensure every LOCAL referenced name resolves to a declaration.
    const refs = new Set<string>();
    collectRefs(root, refs);
    for (const ref of refs) {
      if (!isLocalRef(ref)) continue;
      const key = refName(ref);
      if (key in out) continue;
      const resolved = resolveRef(root, ref);
      if (resolved != null) out[key] = resolved;
    }
    return out;
  };

// Emit 'interface' only when the generated type is an object literal; otherwise emit a 'type' alias.
const emitTsDeclaration = 
  (name: string, schema: JSONSchema): string => {
    const typeExpr = tsTypeFromSchema(schema).trim();
    const doc = jsDoc(schema);
    if (typeExpr.startsWith("{") && typeExpr.endsWith("}")) return `${doc}export interface ${name} ${typeExpr}`;
    return `${doc}export type ${name} = ${typeExpr};`;
  };

export const generateTypesFromJsonSchema = 
  (schema: JSONSchema, rootName = "Root"): string => {
    const defs = collectNamedDefs(schema);
    const defBlocks = Object.entries(defs).map(([name, def]) => emitTsDeclaration(name, def));
    const blocks = [...defBlocks];
    // Only emit a Root declaration when the document itself describes a type
    // (i.e. it's not just a container of definitions).
    if (typeof schema === "boolean" || (schema && (Object.keys(schema).length === 0 || schema.type || schema.properties || schema.enum || schema.$ref || schema.anyOf || schema.oneOf || schema.allOf))) {
      blocks.push(emitTsDeclaration(rootName, schema));
    }
    if (!blocks.length) return "// No types found in JSON Schema";
    return blocks.join("\n\n");
  };

const zodFromSchema = 
  function convertSchemaToZod(schema: JSONSchema): string {
    if (schema === false) return "z.never()";
    if (schema === true) return "z.unknown()";
    if (!schema || typeof schema !== "object") return "z.any()";
    // OpenAPI 3.0 marks a nullable schema with nullable: true (ignored next to $ref).
    if (schema.nullable === true && !schema.$ref) {
      const inner = convertSchemaToZod({ ...schema, nullable: false });
      return inner === "z.null()" ? inner : `${inner}.nullable()`;
    }
    if (schema.$ref && typeof schema.$ref === "string") {
      // External/remote refs can't be resolved in-browser — emit a safe
      // z.unknown() instead of referencing a Schema const that never exists.
      if (!isLocalRef(schema.$ref)) return "z.unknown() /* unresolved external $ref */";
      // z.lazy defers evaluation so a $ref to a schema declared LATER in the
      // file doesn't throw a TDZ ReferenceError (and recursive refs work too).
      return `z.lazy(() => ${refName(schema.$ref)}Schema)`;
    }
    if (schema.enum && Array.isArray(schema.enum)) {
      const allStrings = schema.enum.every((v: any) => typeof v === "string");
      if (allStrings) return `z.enum([${schema.enum.map((v: any) => JSON.stringify(v)).join(", ")}])`;
      return `z.union([${schema.enum.map((v: any) => zodLiteralExpr(v)).join(", ")}])`;
    }
    const t = schema.type;
    if (Array.isArray(t)) {
      return `z.union([${t.map((tt) => convertSchemaToZod({ ...schema, type: tt })).join(", ")}])`;
    }
    switch (t) {
      case "string": {
        let code = "z.string()";
        if (Number.isInteger(schema.minLength) && schema.minLength >= 0) code += `.min(${schema.minLength})`;
        if (Number.isInteger(schema.maxLength) && schema.maxLength >= 0) code += `.max(${schema.maxLength})`;
        if (typeof schema.pattern === "string") code += `.regex(new RegExp(${JSON.stringify(schema.pattern)}))`;
        return code;
      }
      case "number":
      case "integer": {
        let code = t === "integer" ? "z.number().int()" : "z.number()";
        const warnings: string[] = [];
        const applyBound = (
          value: unknown,
          method: "min" | "max" | "gt" | "lt" | "multipleOf",
          label: string
        ) => {
          if (value instanceof ExactNumber) {
            warnings.push(`// warning: ${label} ${value.literal} exceeds double precision`);
            return;
          }
          if (typeof value === "number") {
            if (!Number.isFinite(value)) {
              warnings.push(`// warning: ${label} ${String(value)} exceeds double precision`);
              return;
            }
            if (method === "multipleOf" && !(value > 0)) return;
            code += `.${method}(${value})`;
          }
        };
        applyBound(schema.minimum, "min", "minimum");
        applyBound(schema.maximum, "max", "maximum");
        applyBound(schema.exclusiveMinimum, "gt", "exclusiveMinimum");
        applyBound(schema.exclusiveMaximum, "lt", "exclusiveMaximum");
        applyBound(schema.multipleOf, "multipleOf", "multipleOf");
        if (warnings.length) return `${warnings.join("\n")}\n${code}`;
        return code;
      }
      case "boolean":
        return "z.boolean()";
      case "null":
        return "z.null()";
      case "array": {
        let code = `z.array(${convertSchemaToZod(schema.items ?? {})})`;
        if (Number.isInteger(schema.minItems) && schema.minItems >= 0) code += `.min(${schema.minItems})`;
        if (Number.isInteger(schema.maxItems) && schema.maxItems >= 0) code += `.max(${schema.maxItems})`;
        return code;
      }
      case "object": {
        const props = schema.properties || {};
        const required: string[] = schema.required || [];
        const entries = Object.entries(props).map(([k, v]: [string, any]) => {
          const base = `${JSON.stringify(k)}: ${convertSchemaToZod(v)}`;
          return required.includes(k) ? `  ${base}` : `  ${base}.optional()`;
        });
        const obj = entries.length ? `z.object({\n${entries.join(",\n")}\n})` : `z.object({})`;
        if (schema.additionalProperties) {
          const ap = schema.additionalProperties === true ? "z.any()" : convertSchemaToZod(schema.additionalProperties);
          return `${obj}.catchall(${ap})`;
        }
        return schema.additionalProperties === false ? `${obj}.strict()` : `${obj}.passthrough()`;
      }
      default: {
        if (schema.anyOf) return `z.union([${(schema.anyOf as any[]).map(convertSchemaToZod).join(", ")}])`;
        if (schema.oneOf) return `z.union([${(schema.oneOf as any[]).map(convertSchemaToZod).join(", ")}])`;
        if (schema.allOf && Array.isArray(schema.allOf)) {
          const parts = (schema.allOf as any[]).map(convertSchemaToZod);
          if (!parts.length) return "z.any()";
          return parts.slice(1).reduce((acc, cur) => `z.intersection(${acc}, ${cur})`, parts[0]);
        }
        return "z.any()";
      }
    }
  };

export const generateZodFromJsonSchema = 
  (schema: JSONSchema, rootName = "Root"): string => {
    const defs = collectNamedDefs(schema);
    const header = `import { z } from "zod";`;
    const defBlocks = Object.entries(defs).map(([name, def]) => `export const ${name}Schema = ${zodFromSchema(def)};`);
    const blocks = [header, ...defBlocks];
    if (typeof schema === "boolean" || (schema && (Object.keys(schema).length === 0 || schema.type || schema.properties || schema.enum || schema.$ref || schema.anyOf || schema.oneOf || schema.allOf))) {
      blocks.push(
        `export const ${rootName}Schema = ${zodFromSchema(schema)};\nexport type ${rootName} = z.infer<typeof ${rootName}Schema>;`
      );
    }
    return blocks.join("\n\n");
  };

// OpenAPI / Swagger: pull the schema map from components.schemas (3.x) or
// top-level definitions (Swagger 2.0).
const openApiSchemaMap = (spec: any): Record<string, any> => {
  const fromComponents = spec?.components?.schemas;
  if (fromComponents && typeof fromComponents === "object") return fromComponents;
  if (spec?.definitions && typeof spec.definitions === "object") return spec.definitions;
  return {};
};

export const generateTypesFromOpenAPI = 
  (spec: any): string => {
    const schemas = openApiSchemaMap(spec);
    const entries = Object.entries(schemas as Record<string, any>);
    if (!entries.length) {
      return `// No components.schemas (or Swagger definitions) found in spec`;
    }
    const blocks = entries.map(([rawName, sch]) => emitTsDeclaration(sanitizeName(rawName), sch));
    return blocks.join("\n\n");
  };

export const generateZodFromOpenAPI = 
  (spec: any): string => {
    const schemas = openApiSchemaMap(spec);
    const entries = Object.entries(schemas as Record<string, any>);
    if (!entries.length) {
      return `// No components.schemas (or Swagger definitions) found in spec`;
    }
    const header = `import { z } from "zod";`;
    const blocks = entries.map(
      ([rawName, sch]) => `export const ${sanitizeName(rawName)}Schema = ${zodFromSchema(sch)};`
    );
    return [header, ...blocks].join("\n\n");
  };
