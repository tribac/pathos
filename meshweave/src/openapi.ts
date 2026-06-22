import fs from "node:fs";
import yaml from "js-yaml";
import type { ExposedOp } from "./types";

const METHODS = ["get", "put", "post", "delete", "patch", "options", "head", "trace"];

/** Parse an OpenAPI/Swagger document into the operations a node exposes. */
export function parseExposed(specPath: string): ExposedOp[] {
  const doc = yaml.load(fs.readFileSync(specPath, "utf8")) as any;
  const ops: ExposedOp[] = [];
  const paths = doc?.paths ?? {};
  for (const p of Object.keys(paths)) {
    const item = paths[p] ?? {};
    for (const m of METHODS) {
      const op = item[m];
      if (!op) continue;
      ops.push({
        operationId: op.operationId ?? synthId(m, p),
        method: m.toUpperCase(),
        path: p,
        summary: op.summary,
      });
    }
  }
  return ops;
}

/** Stable fallback id when a spec omits operationId, e.g. POST /payments -> postPayments. */
function synthId(method: string, p: string): string {
  const parts = p
    .split("/")
    .filter(Boolean)
    .map((s) => s.replace(/[{}]/g, ""));
  return method + parts.map(cap).join("");
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
