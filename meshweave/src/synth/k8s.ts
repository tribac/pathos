import type { MeshNode, SystemGraph } from "../types";

/**
 * Synthesize core Kubernetes manifests for a node. The NetworkPolicy is derived
 * from the graph: ingress is allowed only from nodes that actually call this one,
 * and egress only to nodes this one actually calls — so policy tracks real code
 * dependencies instead of a hand-maintained allowlist.
 */
export function k8sManifests(n: MeshNode, g: SystemGraph): unknown[] {
  const ns = n.infra.namespace ?? "default";
  const port = n.infra.port ?? 8080;
  const labels = { app: n.name };
  const out: unknown[] = [];

  out.push({
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: { name: n.name, namespace: ns, labels },
    spec: {
      replicas: n.infra.replicas ?? n.infra.scaling?.min ?? 1,
      selector: { matchLabels: labels },
      template: {
        metadata: { labels: { ...labels }, annotations: { "sidecar.istio.io/inject": "true" } },
        spec: {
          containers: [
            {
              name: n.name,
              image: n.infra.image ?? `${n.name}:latest`,
              ports: [{ containerPort: port, name: "http" }],
            },
          ],
        },
      },
    },
  });

  out.push({
    apiVersion: "v1",
    kind: "Service",
    metadata: { name: n.name, namespace: ns, labels },
    spec: { selector: labels, ports: [{ name: "http", port, targetPort: port }] },
  });

  if (n.infra.scaling) {
    out.push({
      apiVersion: "autoscaling/v2",
      kind: "HorizontalPodAutoscaler",
      metadata: { name: n.name, namespace: ns },
      spec: {
        scaleTargetRef: { apiVersion: "apps/v1", kind: "Deployment", name: n.name },
        minReplicas: n.infra.scaling.min ?? 1,
        maxReplicas: n.infra.scaling.max ?? 1,
        metrics: [
          {
            type: "Resource",
            resource: {
              name: "cpu",
              target: { type: "Utilization", averageUtilization: n.infra.scaling.cpuTarget ?? 80 },
            },
          },
        ],
      },
    });
  }

  out.push(networkPolicy(n, g, ns, port, labels));
  return out;
}

function networkPolicy(
  n: MeshNode,
  g: SystemGraph,
  ns: string,
  port: number,
  labels: Record<string, string>,
): unknown {
  const callers = unique(g.edges.filter((e) => e.to === n.name).map((e) => e.from));
  const callees = unique(g.edges.filter((e) => e.from === n.name).map((e) => e.to));

  const ingressFrom = callers.map((c) => ({ podSelector: { matchLabels: { app: c } } }));
  const egressTo = callees.map((c) => ({ podSelector: { matchLabels: { app: c } } }));

  return {
    apiVersion: "networking.k8s.io/v1",
    kind: "NetworkPolicy",
    metadata: { name: n.name, namespace: ns },
    spec: {
      podSelector: { matchLabels: labels },
      policyTypes: ["Ingress", "Egress"],
      ingress: ingressFrom.length
        ? [{ from: ingressFrom, ports: [{ protocol: "TCP", port }] }]
        : [],
      egress: egressTo.length ? [{ to: egressTo }] : [],
    },
  };
}

const unique = (xs: string[]): string[] => [...new Set(xs)].sort();
