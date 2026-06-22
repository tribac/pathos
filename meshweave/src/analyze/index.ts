import path from "node:path";
import { discoverNodes } from "../discover";
import { parseExposed } from "../openapi";
import { deriveClientEdges } from "./clients";
import { deriveHttpEdges } from "./http";
import { computeDiagnostics } from "../analysis/diagnostics";
import type { Edge, MeshNode, SystemGraph } from "../types";

/** Discover nodes under `root`, resolve their contracts, derive edges, diagnose. */
export function buildGraph(root: string): SystemGraph {
  const discovered = discoverNodes(root);

  const nodes: MeshNode[] = discovered.map((d) => ({
    name: d.manifest.name,
    dir: d.dir,
    runtime: d.manifest.runtime ?? "node",
    exposes: safeParse(path.join(d.dir, d.manifest.spec)),
    infra: d.manifest.infra ?? {},
  }));
  const byName = new Map(nodes.map((n) => [n.name, n]));

  const edges: Edge[] = [];
  for (const d of discovered) {
    const srcDir = path.join(d.dir, d.manifest.src ?? "src");
    edges.push(
      ...deriveClientEdges({
        fromNode: d.manifest.name,
        srcDir,
        manifest: d.manifest,
        nodesByName: byName,
      }),
    );
    edges.push(
      ...deriveHttpEdges({ fromNode: d.manifest.name, srcDir, nodesByName: byName }),
    );
  }

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    nodes,
    edges,
    diagnostics: computeDiagnostics(nodes, edges, byName),
  };
}

function safeParse(specPath: string) {
  try {
    return parseExposed(specPath);
  } catch {
    return [];
  }
}
