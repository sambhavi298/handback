// Writes dashboard.json and alerts.yaml from one list of targets, so the two can never disagree.
// Run after changing a target: node ops/grafana/make-dashboard.mjs
import { writeFileSync } from "node:fs";

// The p95 target of each route, in milliseconds. They match SPEC.md.
const targets = [
  ["One item", "GET", "/api/items/:id", 200],
  ["Browse and search", "GET", "/api/items", 300],
  ["Claim an item", "POST", "/api/items/:id/claims", 400],
  ["Log in", "POST", "/api/auth/login", 800],
  ["Post an item", "POST", "/api/items", 4000],
];
const p95 = (filter) =>
  `1000 * histogram_quantile(0.95, sum by (le, http_request_method, http_route) (rate(http_server_request_duration_seconds_bucket{service_name="handback"${filter}}[10m])))`;
const route = (method, path) => `, http_request_method="${method}", http_route="${path}"`;
const source = { type: "prometheus", uid: "${DS}" };

const panel = (id, title, x, y, w, unit, targetsList, extra = {}) => ({
  id, title, type: "timeseries", datasource: source, gridPos: { x, y, w, h: 8 },
  fieldConfig: { defaults: { unit, min: 0, ...extra }, overrides: [] },
  targets: targetsList.map((target, i) => ({ refId: String.fromCharCode(65 + i), datasource: source, ...target })),
});

const dashboard = {
  title: "Handback", uid: "handback", schemaVersion: 41, refresh: "1m", time: { from: "now-6h", to: "now" },
  templating: { list: [{ name: "DS", label: "Metrics", type: "datasource", query: "prometheus" }] },
  panels: [
    ...targets.map(([title, method, path, ms], i) =>
      panel(i + 1, `${title}: p95, target ${ms} ms`, (i % 3) * 8, Math.floor(i / 3) * 8, 8, "ms",
        [{ expr: p95(route(method, path)), legendFormat: "p95" }],
        { custom: { thresholdsStyle: { mode: "line" } }, thresholds: { mode: "absolute", steps: [{ color: "green", value: null }, { color: "red", value: ms }] } })),
    panel(6, "Requests a second, by status", 16, 8, 8, "reqps",
      [{ expr: 'sum by (http_response_status_code) (rate(http_server_request_duration_seconds_count{service_name="handback"}[5m]))', legendFormat: "{{http_response_status_code}}" }]),
  ],
};
writeFileSync(new URL("dashboard.json", import.meta.url), JSON.stringify(dashboard, null, 2) + "\n");

const rules = targets.map(([title, method, path, ms]) => `  - alert: ${title} is slow
    expr: ${JSON.stringify(`${p95(route(method, path))} > ${ms}`)}
    for: 10m
    labels: { severity: warning }
    annotations: { summary: "The p95 of ${method} ${path} has been over ${ms} ms for 10 minutes." }`);
writeFileSync(new URL("alerts.yaml", import.meta.url), `# Made by make-dashboard.mjs. In Grafana Cloud, import it under Alerts > Alert rules > Import.
groups:
- name: handback-p95
  interval: 1m
  rules:
${rules.join("\n")}
  - alert: Handback has errors
    expr: 'sum(rate(http_server_request_duration_seconds_count{service_name="handback", http_response_status_code=~"5.."}[10m])) / sum(rate(http_server_request_duration_seconds_count{service_name="handback"}[10m])) > 0.05'
    for: 10m
    labels: { severity: critical }
    annotations: { summary: "More than 5% of requests failed for 10 minutes." }
`);
