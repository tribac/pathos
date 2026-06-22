import path from "node:path";
import { Project, SyntaxKind, Node } from "ts-morph";
import type { Edge, MeshNode, NodeManifest } from "../types";

/**
 * Tier-1 edge derivation (high confidence).
 *
 * Convention: a node consumes another node through a client generated from that
 * node's OpenAPI contract. Client methods are named after operationIds, so a call
 * site maps 1:1 to an operation. We recognise the target node from the import:
 *   - explicit manifest.clients override, or
 *   - `.../clients/<node>`  (meshweave's generated layout), or
 *   - `<node>-client` / `@scope/<node>-client` packages.
 *
 * Confidence is "high" when the called method exists in the callee's contract,
 * and "medium" when it does not (a likely drift / typo — surfaced as a diagnostic).
 */
export function deriveClientEdges(opts: {
  fromNode: string;
  srcDir: string;
  manifest: NodeManifest;
  nodesByName: Map<string, MeshNode>;
}): Edge[] {
  const { fromNode, srcDir, manifest, nodesByName } = opts;
  const edges: Edge[] = [];

  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    compilerOptions: { allowJs: true },
  });
  let files;
  try {
    files = project.addSourceFilesAtPaths(path.join(srcDir, "**/*.{ts,tsx,js}"));
  } catch {
    return edges;
  }

  for (const sf of files) {
    // Map every imported symbol that refers to a node-client to its target node.
    const importedToNode = new Map<string, string>();
    for (const imp of sf.getImportDeclarations()) {
      const node = nodeFromSpecifier(imp.getModuleSpecifierValue(), manifest);
      if (!node) continue;
      for (const named of imp.getNamedImports()) importedToNode.set(named.getName(), node);
      const def = imp.getDefaultImport();
      if (def) importedToNode.set(def.getText(), node);
      const ns = imp.getNamespaceImport();
      if (ns) importedToNode.set(ns.getText(), node);
    }
    if (importedToNode.size === 0) continue;

    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const expr = call.getExpression();
      if (!Node.isPropertyAccessExpression(expr)) continue;
      const targetNode = resolveObjectNode(expr.getExpression(), importedToNode);
      if (!targetNode) continue;

      const operationId = expr.getName();
      const dest = nodesByName.get(targetNode);
      const op = dest?.exposes.find((o) => o.operationId === operationId);

      edges.push({
        from: fromNode,
        to: targetNode,
        operationId,
        method: op?.method,
        path: op?.path,
        evidence: {
          kind: "generated-client",
          file: path.relative(process.cwd(), sf.getFilePath()),
          line: call.getStartLineNumber(),
          snippet: call.getText().slice(0, 120),
          confidence: op ? "high" : "medium",
        },
      });
    }
  }
  return dedupe(edges);
}

function nodeFromSpecifier(spec: string, manifest: NodeManifest): string | undefined {
  const override = manifest.clients?.find((c) => spec === c.module || spec.endsWith(c.module));
  if (override) return override.node;
  const byDir = spec.match(/clients\/([\w-]+)$/);
  if (byDir) return byDir[1];
  const byPkg = spec.match(/([\w-]+)-client$/);
  if (byPkg) return byPkg[1];
  return undefined;
}

/**
 * Resolve the node a call's receiver object refers to:
 *   - the imported symbol used directly (singleton/object), or
 *   - a variable bound to `new XClient()` / `createXClient()` where X is imported.
 */
function resolveObjectNode(obj: Node, map: Map<string, string>): string | undefined {
  const text = obj.getText();
  if (map.has(text)) return map.get(text);

  if (Node.isIdentifier(obj)) {
    try {
      const decl = obj.getSymbol()?.getValueDeclaration();
      if (decl && Node.isVariableDeclaration(decl)) {
        const init = decl.getInitializer();
        if (init && Node.isNewExpression(init)) {
          const cls = init.getExpression().getText();
          if (map.has(cls)) return map.get(cls);
        }
        if (init && Node.isCallExpression(init)) {
          const fn = init.getExpression().getText();
          if (map.has(fn)) return map.get(fn);
        }
      }
    } catch {
      /* symbol resolution is best-effort */
    }
  }
  return undefined;
}

function dedupe(edges: Edge[]): Edge[] {
  const seen = new Set<string>();
  const out: Edge[] = [];
  for (const e of edges) {
    const k = `${e.from}->${e.to}:${e.operationId}@${e.evidence.file}:${e.evidence.line}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}
