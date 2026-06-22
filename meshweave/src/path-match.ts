import type { ExposedOp } from "./types";

/**
 * Match a concrete request (method + path) against a node's exposed operations,
 * treating `{param}` segments as wildcards. Used by the HTTP-call heuristic to
 * map a raw URL back to an operationId.
 */
export function matchOperation(
  ops: ExposedOp[],
  method: string,
  concretePath: string,
): ExposedOp | undefined {
  const m = method.toUpperCase();
  const segs = trim(concretePath).split("/");
  for (const op of ops) {
    if (op.method !== m) continue;
    const tmpl = trim(op.path).split("/");
    if (tmpl.length !== segs.length) continue;
    let ok = true;
    for (let i = 0; i < tmpl.length; i++) {
      const t = tmpl[i];
      if (t.startsWith("{") && t.endsWith("}")) continue; // path param wildcard
      if (t !== segs[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return op;
  }
  return undefined;
}

const trim = (s: string): string => s.split("?")[0].replace(/^\/+|\/+$/g, "");
