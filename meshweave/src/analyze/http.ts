import path from "node:path";
import { Project, SyntaxKind, Node } from "ts-morph";
import type { Edge, MeshNode } from "../types";
import { matchOperation } from "../path-match";

const HTTP_FNS = new Set(["fetch", "get", "post", "put", "delete", "patch", "request"]);

/**
 * Tier-2 edge derivation (low confidence, best-effort).
 *
 * Scans literal-URL HTTP calls (fetch/axios/got style) and matches the host to a
 * node and the path to an operation. This is intentionally conservative: dynamic
 * URLs and config-driven base paths are NOT resolved, so misses are expected.
 * Every edge it produces is marked low confidence — never treated as ground truth.
 */
export function deriveHttpEdges(opts: {
  fromNode: string;
  srcDir: string;
  nodesByName: Map<string, MeshNode>;
}): Edge[] {
  const { fromNode, srcDir, nodesByName } = opts;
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
    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const fn = calleeName(call.getExpression());
      if (!HTTP_FNS.has(fn)) continue;

      const arg = call.getArguments()[0];
      if (!arg || !Node.isStringLiteral(arg)) continue;
      const url = parseUrl(arg.getLiteralText());
      if (!url) continue;

      const target = matchHost(url.host, nodesByName);
      if (!target) continue;

      const method = fn === "fetch" || fn === "request" ? "GET" : fn.toUpperCase();
      const op = matchOperation(target.exposes, method, url.pathname);

      edges.push({
        from: fromNode,
        to: target.name,
        operationId: op?.operationId,
        method: op?.method ?? method,
        path: op?.path ?? url.pathname,
        evidence: {
          kind: "http-call",
          file: path.relative(process.cwd(), sf.getFilePath()),
          line: call.getStartLineNumber(),
          snippet: arg.getLiteralText(),
          confidence: "low",
        },
      });
    }
  }
  return edges;
}

function calleeName(expr: Node): string {
  if (Node.isIdentifier(expr)) return expr.getText();
  if (Node.isPropertyAccessExpression(expr)) return expr.getName();
  return "";
}

function parseUrl(raw: string): { host: string; pathname: string } | undefined {
  try {
    const u = new URL(raw);
    return { host: u.hostname, pathname: u.pathname };
  } catch {
    return undefined;
  }
}

/** Match a hostname to a node via its declared istio hosts or its name. */
function matchHost(host: string, nodesByName: Map<string, MeshNode>): MeshNode | undefined {
  for (const n of nodesByName.values()) {
    if (n.infra.istio?.hosts?.some((h) => host === h)) return n;
  }
  const label = host.split(".")[0];
  return nodesByName.get(label);
}
