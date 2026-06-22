// The System Graph IR — the single artifact every meshweave feature reads and writes.
// A node is defined by its OpenAPI contract (what it exposes); edges between nodes are
// *derived from code* (what it consumes). Every edge carries evidence + confidence
// because it is inferred, not declared.

export type Confidence = "high" | "medium" | "low";

/** An operation a node exposes, taken from its OpenAPI contract. */
export interface ExposedOp {
  operationId: string;
  method: string; // GET, POST, ...
  path: string; // /payments/{id}
  summary?: string;
}

export interface IstioConfig {
  /** name of the istio ingress Gateway to attach to; omit for mesh-internal only */
  gateway?: string;
  /** external hostnames this node serves */
  hosts?: string[];
  /** per-route request timeout, e.g. "2s" */
  timeout?: string;
  /** retry attempts on failure */
  retries?: number;
}

export interface ScalingConfig {
  min?: number;
  max?: number;
  /** target average CPU utilization percentage for the HPA */
  cpuTarget?: number;
}

export interface InfraConfig {
  /** deployment platform, e.g. "eks" */
  platform?: string;
  cluster?: string;
  namespace?: string;
  image?: string;
  port?: number;
  replicas?: number;
  istio?: IstioConfig;
  scaling?: ScalingConfig;
}

/** Optional explicit override mapping an import module to the node it is a client for. */
export interface ClientBinding {
  module: string;
  node: string;
}

/** node.yaml — the manifest tying a node's three layers together. */
export interface NodeManifest {
  name: string;
  /** runtime that drives the code analyzer, e.g. "node" */
  runtime?: string;
  /** path (relative to node dir) to the OpenAPI contract */
  spec: string;
  /** path (relative to node dir) to the implementation source; defaults to "src" */
  src?: string;
  /** explicit client→node bindings; usually inferred, declare only to override */
  clients?: ClientBinding[];
  infra?: InfraConfig;
}

/** A node as it appears in the resolved graph. */
export interface MeshNode {
  name: string;
  dir: string;
  runtime: string;
  exposes: ExposedOp[];
  infra: InfraConfig;
}

/** Why an edge was inferred, and how much to trust it. */
export interface Evidence {
  kind: "generated-client" | "http-call";
  file: string;
  line: number;
  snippet?: string;
  confidence: Confidence;
}

/** A derived dependency: `from` calls `operationId` on `to`. */
export interface Edge {
  from: string;
  to: string;
  /** the callee operation, if the call site could be resolved to one */
  operationId?: string;
  method?: string;
  path?: string;
  evidence: Evidence;
}

export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
  severity: Severity;
  code: string; // DRIFT_OP_MISSING, UNKNOWN_TARGET, ORPHAN_OP, CYCLE
  message: string;
  node?: string;
  edge?: { from: string; to: string; operationId?: string };
}

export interface SystemGraph {
  version: 1;
  generatedAt: string;
  nodes: MeshNode[];
  edges: Edge[];
  diagnostics: Diagnostic[];
}
