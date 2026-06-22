#!/usr/bin/env node
import fs from "node:fs";
import { buildGraph } from "./analyze";
import { toMermaid } from "./analysis/graph";
import { impactOf } from "./analysis/impact";
import { synthesize } from "./synth";
import type { SystemGraph } from "./types";

const HELP = `meshweave (mw) — model a service mesh from code

Usage:
  mw analyze <root> [-o graph.json]   Build the System Graph IR and print a summary
  mw graph   <root>                   Print the mesh as a Mermaid diagram
  mw drift   <root>                   Print diagnostics (drift, orphans, cycles, ...)
  mw impact  <node> [op] <root>       Show who is affected if node[/op] changes
  mw synth   <root> [-o dir]          Synthesize k8s + Istio manifests per node

A node is a directory containing node.yaml + an OpenAPI contract. Edges between
nodes are derived from the implementation code (see README).`;

function main(argv: string[]): number {
  const [cmd, ...rest] = argv;
  const { positionals, flags } = parseArgs(rest);

  switch (cmd) {
    case "analyze": {
      const g = buildGraph(req(positionals[0], "root"));
      if (flags.o) {
        fs.writeFileSync(flags.o, JSON.stringify(g, null, 2));
        console.log(`wrote ${flags.o}`);
      }
      printSummary(g);
      return 0;
    }
    case "graph": {
      console.log(toMermaid(buildGraph(req(positionals[0], "root"))));
      return 0;
    }
    case "drift": {
      const g = buildGraph(req(positionals[0], "root"));
      printDiagnostics(g);
      return g.diagnostics.some((d) => d.severity === "error") ? 1 : 0;
    }
    case "impact": {
      // Last positional is the root; first is the node; optional middle is the op.
      const root = req(positionals[positionals.length - 1], "root");
      const node = req(positionals[0], "node");
      const op = positionals.length === 3 ? positionals[1] : undefined;
      printImpact(buildGraph(root), node, op);
      return 0;
    }
    case "synth": {
      const g = buildGraph(req(positionals[0], "root"));
      const dir = flags.o ?? "manifests";
      const files = synthesize(g, dir);
      console.log(`wrote ${files.length} manifest file(s) to ${dir}/`);
      for (const f of files) console.log(`  ${f}`);
      return 0;
    }
    case "help":
    case undefined:
      console.log(HELP);
      return 0;
    default:
      console.error(`unknown command: ${cmd}\n`);
      console.log(HELP);
      return 2;
  }
}

function printSummary(g: SystemGraph): void {
  const errors = g.diagnostics.filter((d) => d.severity === "error").length;
  const warnings = g.diagnostics.filter((d) => d.severity === "warning").length;
  console.log(`nodes: ${g.nodes.length}  edges: ${g.edges.length}`);
  for (const e of g.edges) {
    console.log(
      `  ${e.from} -> ${e.to}.${e.operationId ?? "?"}  [${e.evidence.confidence}, ${e.evidence.kind} @ ${e.evidence.file}:${e.evidence.line}]`,
    );
  }
  console.log(`diagnostics: ${errors} error(s), ${warnings} warning(s)`);
}

function printDiagnostics(g: SystemGraph): void {
  if (g.diagnostics.length === 0) {
    console.log("no diagnostics — mesh is consistent");
    return;
  }
  for (const d of g.diagnostics) {
    console.log(`[${d.severity.toUpperCase()}] ${d.code}: ${d.message}`);
  }
}

function printImpact(g: SystemGraph, node: string, op?: string): void {
  const r = impactOf(g, node, op);
  console.log(`impact of ${node}${op ? "." + op : ""}:`);
  console.log(`  direct callers: ${r.directCallers.map((e) => e.from).join(", ") || "(none)"}`);
  console.log(`  upstream (transitive): ${r.upstream.join(", ") || "(none)"}`);
}

function parseArgs(args: string[]): { positionals: string[]; flags: Record<string, string> } {
  const positionals: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" || a === "--out") flags.o = args[++i];
    else positionals.push(a);
  }
  return { positionals, flags };
}

function req<T>(v: T | undefined, name: string): T {
  if (v === undefined) {
    console.error(`missing required argument: ${name}\n`);
    console.log(HELP);
    process.exit(2);
  }
  return v;
}

process.exit(main(process.argv.slice(2)));
