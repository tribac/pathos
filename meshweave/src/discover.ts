import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import type { NodeManifest } from "./types";

export interface DiscoveredNode {
  dir: string;
  manifest: NodeManifest;
}

/** Walk `root` for directories containing a node.yaml manifest. */
export function discoverNodes(root: string): DiscoveredNode[] {
  const out: DiscoveredNode[] = [];
  walk(path.resolve(root), out);
  return out.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
}

function walk(dir: string, out: DiscoveredNode[]): void {
  const manifestPath = path.join(dir, "node.yaml");
  if (fs.existsSync(manifestPath)) {
    const manifest = yaml.load(fs.readFileSync(manifestPath, "utf8")) as NodeManifest;
    if (manifest && manifest.name) out.push({ dir, manifest });
    // A node owns its subtree; don't descend into it looking for nested nodes.
    return;
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.isDirectory() && e.name !== "node_modules" && !e.name.startsWith(".")) {
      walk(path.join(dir, e.name), out);
    }
  }
}
