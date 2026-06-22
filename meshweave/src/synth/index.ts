import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { k8sManifests } from "./k8s";
import { istioManifests } from "./istio";
import type { SystemGraph } from "../types";

/**
 * Render all infrastructure manifests for the mesh into `outDir`, one file per
 * node containing its k8s + Istio resources as a multi-document YAML.
 */
export function synthesize(g: SystemGraph, outDir: string): string[] {
  fs.mkdirSync(outDir, { recursive: true });
  const written: string[] = [];

  for (const n of g.nodes) {
    const docs = [...k8sManifests(n, g), ...istioManifests(n)];
    const body = docs.map((d) => yaml.dump(d, { noRefs: true, lineWidth: 120 })).join("---\n");
    const file = path.join(outDir, `${n.name}.yaml`);
    fs.writeFileSync(file, body);
    written.push(file);
  }
  return written;
}
