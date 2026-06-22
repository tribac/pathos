import type { Diagnostic, Edge, MeshNode } from "../types";

/**
 * Turn the derived graph into actionable findings:
 *   UNKNOWN_TARGET   - a call to a node that doesn't exist in the mesh
 *   DRIFT_OP_MISSING - a call to an operation not in the callee's current contract
 *   ORPHAN_OP        - an exposed operation with no detected callers
 *   CYCLE            - a dependency cycle between nodes
 */
export function computeDiagnostics(
  nodes: MeshNode[],
  edges: Edge[],
  byName: Map<string, MeshNode>,
): Diagnostic[] {
  const diags: Diagnostic[] = [];
  const calledOps = new Map<string, Set<string>>(); // node -> operationIds with a real caller

  for (const e of edges) {
    const dest = byName.get(e.to);
    if (!dest) {
      diags.push({
        severity: "error",
        code: "UNKNOWN_TARGET",
        message: `${e.from} calls unknown node "${e.to}"`,
        edge: { from: e.from, to: e.to, operationId: e.operationId },
      });
      continue;
    }
    if (!e.operationId) continue;
    const known = dest.exposes.some((o) => o.operationId === e.operationId);
    if (!known) {
      diags.push({
        severity: "error",
        code: "DRIFT_OP_MISSING",
        message: `${e.from} calls ${e.to}.${e.operationId}, which is not defined in ${e.to}'s contract`,
        edge: { from: e.from, to: e.to, operationId: e.operationId },
      });
    } else {
      if (!calledOps.has(e.to)) calledOps.set(e.to, new Set());
      calledOps.get(e.to)!.add(e.operationId);
    }
  }

  for (const n of nodes) {
    const called = calledOps.get(n.name) ?? new Set();
    for (const op of n.exposes) {
      if (!called.has(op.operationId)) {
        diags.push({
          severity: "info",
          code: "ORPHAN_OP",
          message: `${n.name}.${op.operationId} (${op.method} ${op.path}) has no detected callers`,
          node: n.name,
        });
      }
    }
  }

  for (const cycle of findCycles(nodes, edges)) {
    diags.push({
      severity: "warning",
      code: "CYCLE",
      message: `dependency cycle: ${cycle.join(" -> ")}`,
    });
  }

  return diags;
}

/** DFS cycle detection over node→node adjacency (known targets only). */
function findCycles(nodes: MeshNode[], edges: Edge[]): string[][] {
  const adj = new Map<string, Set<string>>();
  const names = new Set(nodes.map((n) => n.name));
  for (const e of edges) {
    if (!names.has(e.from) || !names.has(e.to) || e.from === e.to) continue;
    if (!adj.has(e.from)) adj.set(e.from, new Set());
    adj.get(e.from)!.add(e.to);
  }

  const cycles: string[][] = [];
  const seen = new Set<string>();
  const state = new Map<string, number>(); // 0 visiting, 1 done

  const dfs = (node: string, stack: string[]): void => {
    state.set(node, 0);
    stack.push(node);
    for (const next of adj.get(node) ?? []) {
      if (state.get(next) === 0) {
        const i = stack.indexOf(next);
        const cyc = [...stack.slice(i), next];
        const key = [...cyc].sort().join("|");
        if (!seen.has(key)) {
          seen.add(key);
          cycles.push(cyc);
        }
      } else if (state.get(next) === undefined) {
        dfs(next, stack);
      }
    }
    stack.pop();
    state.set(node, 1);
  };

  for (const n of nodes) if (state.get(n.name) === undefined) dfs(n.name, []);
  return cycles;
}
