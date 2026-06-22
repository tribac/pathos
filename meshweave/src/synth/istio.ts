import type { MeshNode } from "../types";

/**
 * Synthesize Istio manifests for a node: a DestinationRule (with sane outlier
 * detection), an optional ingress Gateway when the node serves external hosts,
 * and a VirtualService carrying the node's timeout/retry policy.
 */
export function istioManifests(n: MeshNode): unknown[] {
  const ns = n.infra.namespace ?? "default";
  const port = n.infra.port ?? 8080;
  const istio = n.infra.istio;
  const fqdn = `${n.name}.${ns}.svc.cluster.local`;
  const out: unknown[] = [];

  out.push({
    apiVersion: "networking.istio.io/v1beta1",
    kind: "DestinationRule",
    metadata: { name: n.name, namespace: ns },
    spec: {
      host: fqdn,
      trafficPolicy: {
        connectionPool: { http: { maxRequestsPerConnection: 100 } },
        outlierDetection: { consecutive5xxErrors: 5, interval: "30s", baseEjectionTime: "30s" },
      },
    },
  });

  if (istio?.gateway && istio.hosts?.length) {
    out.push({
      apiVersion: "networking.istio.io/v1beta1",
      kind: "Gateway",
      metadata: { name: `${n.name}-gw`, namespace: ns },
      spec: {
        selector: { istio: "ingressgateway" },
        servers: [
          {
            port: { number: 443, name: "https", protocol: "HTTPS" },
            hosts: istio.hosts,
            tls: { mode: "SIMPLE", credentialName: `${n.name}-cert` },
          },
        ],
      },
    });
  }

  const route: Record<string, unknown> = {
    route: [{ destination: { host: fqdn, port: { number: port } } }],
  };
  if (istio?.timeout) route.timeout = istio.timeout;
  if (istio?.retries) {
    route.retries = { attempts: istio.retries, perTryTimeout: istio.timeout ?? "2s" };
  }

  const vs: Record<string, any> = {
    apiVersion: "networking.istio.io/v1beta1",
    kind: "VirtualService",
    metadata: { name: n.name, namespace: ns },
    spec: { hosts: istio?.hosts?.length ? istio.hosts : [fqdn], http: [route] },
  };
  if (istio?.gateway) vs.spec.gateways = [`${n.name}-gw`];
  out.push(vs);

  return out;
}
