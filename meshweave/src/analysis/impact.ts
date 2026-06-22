import type { Edge, SystemGraph } from "../types";

export interface ImpactReport {
  node: string;
  operationId?: string;
  directCallers: Edge[];
  /** all upstream nodes that depend, directly or transitively, on the target */
  upstream: string[];
}

/**
 * Blast radius: if `node` (optionally a specific operation) changes, who is affected?
 * Walks inbound edges to collect direct callers and the transitive upstream set.
 */
export function impactOf(g: SystemGraph, node: string, operationId?: string): ImpactReport {
  const directCallers = g.edges.filter(
    (e) => e.to === node && (!operationId || e.operationId === operationId),
  );

  const upstream = new Set<string>();
  const stack = directCallers.map((e) => e.from);
  while (stack.length) {
    const cur = stack.pop()!;
    if (upstream.has(cur)) continue;
    upstream.add(cur);
    for (const e of g.edges) if (e.to === cur) stack.push(e.from);
  }

  return { node, operationId, directCallers, upstream: [...upstream].sort() };
}
