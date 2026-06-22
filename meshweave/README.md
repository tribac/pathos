# meshweave

Model a **service mesh from code**. Each service is a *node* defined by its
OpenAPI/Swagger contract; the dependencies between nodes are **derived from the
implementation** (not hand-declared); and full EKS/Istio/Kubernetes manifests are
**synthesized from the resulting model**.

> Status: early prototype. The analyzer targets TypeScript/JavaScript today.

## The idea

A node has three layers:

| Layer | Source | Meaning |
|-------|--------|---------|
| Contract | `openapi.yaml` | what the node **exposes** |
| Implementation | `src/` | code that fulfils the contract and **consumes** other nodes |
| Infrastructure | `node.yaml` `infra:` | where/how it runs (EKS, Istio, scaling) |

Everything keys off one artifact — the **System Graph IR** (`src/types.ts`):
nodes plus edges, where each edge means *"A calls operationId on B"* and carries
**evidence + confidence** because it was inferred from code.

```
                 derive edges from code
   openapi.yaml ───────────────► System Graph IR ──┬──► diagram (mermaid)
   src/  ────────────────────────►   (nodes,        ├──► drift / orphans / cycles
   node.yaml infra ──────────────►    edges,        ├──► impact / blast radius
                                       diagnostics)  └──► k8s + Istio manifests
```

## Quick start

```bash
npm install
npm run demo          # analyze + graph + drift on examples/nodes
```

Individual commands (`npm run mw -- <cmd>`):

```bash
mw analyze <root> -o graph.json   # build the IR, print nodes/edges + evidence
mw graph   <root>                 # Mermaid diagram (dashed = low confidence)
mw drift   <root>                 # diagnostics; non-zero exit on errors (CI-friendly)
mw impact  <node> [op] <root>     # who breaks if node[/op] changes
mw synth   <root> -o manifests/   # per-node k8s + Istio manifests
```

## How edge derivation works

- **Tier 1 — generated clients (high confidence).** A node consumes another
  through a client whose methods are named after the callee's `operationId`s.
  The target node is recognised from the import (`.../clients/<node>`,
  `<node>-client`, or a `clients:` override in `node.yaml`) and each call site
  maps to an operation. Calling a method not in the callee's contract →
  **medium** confidence + a `DRIFT_OP_MISSING` diagnostic.
- **Tier 2 — literal-URL HTTP calls (low confidence).** `fetch`/axios-style calls
  with a string URL are matched host→node, path→operation. Dynamic/config-driven
  URLs are deliberately not resolved.

The #1 known limitation is tier 2: config-driven base URLs make pure static
derivation leaky, which is exactly why meshweave leans on the generated-client
convention and marks everything else low confidence rather than guessing.

## Layout

```
src/
  types.ts              # the System Graph IR
  discover.ts           # find node.yaml manifests under a root
  openapi.ts            # OpenAPI contract -> exposed operations
  path-match.ts         # match method+path -> operationId
  analyze/
    clients.ts          # tier-1 edge derivation (ts-morph AST)
    http.ts             # tier-2 edge derivation (literal URLs)
    index.ts            # build the full graph
  analysis/
    diagnostics.ts      # drift / orphan / unknown-target / cycle
    graph.ts            # Mermaid rendering
    impact.ts           # blast-radius analysis
  synth/
    k8s.ts              # Deployment/Service/HPA/NetworkPolicy
    istio.ts            # DestinationRule/Gateway/VirtualService
    index.ts            # write manifests per node
  cli.ts
examples/nodes/         # runnable two-node mesh (payments -> ledger)
```

## Roadmap

- Additional runtime analyzers (Go, Python, Java) behind the existing interface.
- Reconcile derived edges with runtime traces (Istio telemetry / OpenTelemetry).
- Richer infra targets (Kustomize overlays, ServiceEntry, AuthorizationPolicy).
- JSON Schema published for `node.yaml` and the IR.

This started as a brainstorm; `SKILL.md` documents how an agent should drive it.
