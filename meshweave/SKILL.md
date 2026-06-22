---
name: meshweave
description: >-
  Model and analyze a service mesh from code. Use when the user wants to treat
  services as "nodes" defined by an OpenAPI/Swagger contract, derive the
  dependency graph between them from their implementation code, detect contract
  drift / orphaned or undefined endpoints / dependency cycles, render the mesh as
  a diagram, do impact ("what breaks if I change X") analysis, or synthesize
  EKS/Istio/Kubernetes manifests from the model. Trigger on mentions of openapi
  nodes, service mesh modeling, istio/eks config generation, or API dependency
  graphs.
---

# meshweave

meshweave turns a set of services into a verifiable model. A **node** is a
service defined by three layers:

1. **Contract** — an OpenAPI/Swagger file. What the node *exposes*.
2. **Implementation** — code fulfilling the contract, which *consumes* other nodes.
3. **Infrastructure** — where/how it runs (EKS, namespace, Istio routing, scaling).

The connective tissue is the **System Graph IR**: nodes + edges, where every edge
("A calls operationId on B") is **derived from A's code**, not declared, and
carries evidence + a confidence level. Everything else (diagrams, drift checks,
impact analysis, infra synthesis) reads that IR.

## On-disk layout meshweave expects

```
<root>/
  payments/
    node.yaml        # manifest: name, runtime, spec, src, infra
    openapi.yaml     # the contract (exposed operations)
    src/             # implementation (analyzed for outbound calls)
  ledger/
    node.yaml
    openapi.yaml
    src/
```

`node.yaml`:

```yaml
name: payments
runtime: node
spec: openapi.yaml          # relative to the node dir
src: src
infra:
  platform: eks
  cluster: prod-us-east-1
  namespace: payments
  image: registry.example.com/payments:2.1.0
  port: 8080
  scaling: { min: 2, max: 10, cpuTarget: 70 }
  istio:
    gateway: public
    hosts: [payments.api.example.com]
    timeout: 2s
    retries: 3
```

## How edges are derived from code (important)

meshweave does **not** ask the author to declare dependencies. It infers them:

- **Tier 1 — generated-client usage (high confidence).** Convention: a node calls
  another through a client whose methods are named after the callee's
  operationIds. meshweave recognises the target node from the import specifier
  (`.../clients/<node>`, `<node>-client`, or a `clients:` override in node.yaml)
  and maps each call site to an operation. If the called method isn't in the
  callee's contract, the edge is **medium** confidence and flagged as drift.
- **Tier 2 — literal-URL HTTP calls (low confidence).** `fetch`/axios-style calls
  with a string URL are matched by host→node and path→operation. Dynamic or
  config-driven URLs are intentionally NOT resolved; these edges are always low
  confidence and never treated as ground truth.

Currently the analyzer targets the TypeScript/JavaScript runtime (via AST, not
regex). Other runtimes plug in behind the same interface.

## Workflow

Run commands with `npm run mw -- <cmd>` (or `mw <cmd>` once built/installed).

1. **Build & inspect the model**
   `mw analyze <root> -o graph.json` — writes the IR and prints nodes/edges with
   evidence. Start here.
2. **Check consistency**
   `mw drift <root>` — reports `DRIFT_OP_MISSING` (calling an op not in the
   callee's contract), `UNKNOWN_TARGET`, `ORPHAN_OP` (exposed but uncalled),
   `CYCLE`. Exit code is non-zero if any errors. Good for CI.
3. **Visualize**
   `mw graph <root>` — Mermaid flowchart; high-confidence edges solid, others dashed.
4. **Impact / blast radius**
   `mw impact <node> [operationId] <root>` — direct + transitive callers; answer
   "if I change this, who breaks?"
5. **Synthesize infra**
   `mw synth <root> -o manifests/` — per-node Deployment, Service, HPA,
   NetworkPolicy, and Istio DestinationRule/Gateway/VirtualService. The
   NetworkPolicy ingress/egress is derived from the graph, so network access
   tracks real code dependencies.

## When helping a user

- To **add a node**: create `<root>/<name>/` with `node.yaml` + `openapi.yaml` +
  `src/`, then run `analyze` to confirm it's discovered.
- To **wire A→B**: have A call B through a `src/clients/<B>.ts` client whose
  methods match B's operationIds; `analyze`/`drift` confirms the edge resolves.
- After contract or code changes, run `drift` and surface `DRIFT_OP_MISSING`
  errors first — they mean code calls an endpoint that no longer exists.
- Treat tier-2 (low confidence) edges as leads to verify, not facts.

See `README.md` for architecture details and `examples/` for a runnable
two-node mesh (`payments` → `ledger`) that demonstrates a drift edge.
