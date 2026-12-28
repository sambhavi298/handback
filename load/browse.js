// A k6 load test of what most visitors do: look at the list, search, open an item.
// Run: npm run load   (against another address: npm run load -- -e SITE=https://...)
import { check, sleep } from "k6";
import http from "k6/http";

const site = __ENV.SITE || "http://host.docker.internal:3000";

export const options = {
  // The rate stays under the limit of 600 requests a minute for one visitor address.
  scenarios: { visitors: { executor: "constant-arrival-rate", rate: 3, timeUnit: "1s", duration: "50s", preAllocatedVUs: 10 } },
  thresholds: {
    "http_req_duration{page:browse}": ["p(95)<300"],
    "http_req_duration{page:search}": ["p(95)<300"],
    "http_req_duration{page:item}": ["p(95)<200"],
    http_req_failed: ["rate<0.01"],
  },
};

const words = ["bottle", "bag", "key", "note", "blue"];

export default function () {
  const list = http.get(`${site}/api/items`, { tags: { page: "browse" } });
  check(list, { "24 items": (res) => res.json("items").length === 24 });
  sleep(0.5);
  http.get(`${site}/api/items?q=${words[Math.floor(Math.random() * words.length)]}`, { tags: { page: "search" } });
  sleep(0.5);
  const items = list.json("items");
  http.get(`${site}/api/items/${items[Math.floor(Math.random() * items.length)].id}`, { tags: { page: "item", name: "item" } });
}
