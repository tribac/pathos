import type { SystemGraph } from "../types";

/** Render the system graph as a Mermaid flowchart. Low-confidence edges are dashed. */
export function toMermaid(g: SystemGraph): string {
  const lines = ["flowchart LR"];
  for (const n of g.nodes) lines.push(`  ${id(n.name)}["${n.name}"]`);

  const seen = new Set<string>();
  for (const e of g.edges) {
    const key = `${e.from}->${e.to}:${e.operationId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const arrow = e.evidence.confidence === "high" ? "-->" : "-.->";
    lines.push(`  ${id(e.from)} ${arrow}|${e.operationId ?? "?"}| ${id(e.to)}`);
  }
  return lines.join("\n");
}

const id = (s: string): string => s.replace(/[^a-zA-Z0-9_]/g, "_");
