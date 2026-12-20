import { mockPickups, mockRequests } from "./mock";
const BASE = import.meta.env.VITE_API_URL;

const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";
let pickups = structuredClone(mockPickups);
let requests = structuredClone(mockRequests);
const wait = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 300));
const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };

async function mockRequest(path, options) {
  const method = options.method || "GET";
  const [route, qs = ""] = path.split("?");
  const q = Object.fromEntries(new URLSearchParams(qs));
  const body = options.body ? JSON.parse(options.body) : {};
  const now = new Date().toISOString();

  if (route === "/pickups" && method === "GET") {
    const st = q.status || "available";
    return wait({ pickups: pickups.filter((p) =>
      (st === "all" || p.status === st) &&
      (!q.claimedBy || p.claimedBy === q.claimedBy) &&
      (!q.collectionPoint || p.collectionPoint === q.collectionPoint)) });
  }
  if (route === "/pickups" && method === "POST") {
    const p = { pickupId: crypto.randomUUID(), ...body, status: "available", createdAt: now,
      claimedBy: null, claimedAt: null, requestId: null, requestVersion: null, deliveredAt: null };
    pickups.unshift(p);
    return wait(p);
  }
  if (route === "/pickups/claim") {
    const p = pickups.find((x) => x.pickupId === body.pickupId);
    const r = requests.find((x) => x.requestId === body.requestId);
    if (!p || !r) fail(404, "Not found");
    if (p.status !== "available") fail(409, "Someone just claimed this bundle.");
    if (r.status !== "open") fail(409, "This request is no longer open.");
    Object.assign(p, { status: "claimed", claimedBy: body.volunteerName, claimedAt: now,
      requestId: r.requestId, requestVersion: r.version });
    return wait({ pickup: p });
  }
  if (route === "/pickups/deliver") {
    const p = pickups.find((x) => x.pickupId === body.pickupId);
    if (!p) fail(404, "Not found");
    if (p.claimedBy !== body.volunteerName) fail(403, "Only the volunteer who claimed this bundle can deliver it.");
    if (p.status !== "claimed") fail(409, "This bundle is not in claimed status.");
    Object.assign(p, { status: "delivered", deliveredAt: now });
    return wait({ pickup: p });
  }
  if (route === "/requests" && method === "GET") {
    const st = q.status || "open";
    return wait({ requests: requests.filter((r) =>
      (st === "all" || r.status === st) &&
      (!q.shelterName || r.shelterName === q.shelterName) &&
      (!q.itemType || r.itemType === q.itemType)) });
  }
  if (route === "/requests" && method === "POST") {
    const r = { requestId: crypto.randomUUID(), ...body, status: "open", version: 1, createdAt: now, updatedAt: now };
    requests.unshift(r);
    return wait(r);
  }
  if (route.startsWith("/requests/") && method === "PUT") {
    const r = requests.find((x) => x.requestId === route.split("/")[2]);
    if (!r) fail(404, "Not found");
    if (r.status === "cancelled") fail(409, "This request is already cancelled.");
    Object.assign(r, body, { version: r.version + 1, updatedAt: now });
    return wait({ request: r });
  }
  fail(404, "Unknown route");
}

async function request(path, options = {}) {
  if (USE_MOCK) return mockRequest(path, options);
  if (!BASE) throw new Error("API URL is not set yet (VITE_API_URL)");
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("The server sent an unexpected response");
  }
  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong");
    err.status = res.status;
    throw err;
  }
  return data;
}

const post = (path, body) => request(path, { method: "POST", body: JSON.stringify(body) });

export const listPickups = (params = {}) => request(`/pickups?${new URLSearchParams(params)}`);
export const createPickup = (body) => post("/pickups", body);
export const claimPickup = (body) => post("/pickups/claim", body);
export const deliverPickup = (body) => post("/pickups/deliver", body);
export const reassignPickup = ({ requestId, ...rest }) =>
  post("/pickups/reassign", { ...rest, newRequestId: requestId });
export const listRequests = (params = {}) => request(`/requests?${new URLSearchParams(params)}`);
export const createRequest = (body) => post("/requests", body);
export const updateRequest = (id, body) =>
  request(`/requests/${id}`, { method: "PUT", body: JSON.stringify(body) });