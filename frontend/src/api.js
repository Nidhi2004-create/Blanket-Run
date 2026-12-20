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
      (!q.collectionPoint || p.collectionPoint === q.collectionPoint) &&
      (!q.requestId || p.requestId === q.requestId)) });
  }
  if (route === "/pickups" && method === "POST") {
    const p = { pickupId: crypto.randomUUID(), ...body, status: "available", createdAt: now,
      claimedBy: null, claimedByKey: null, teamName: null, teamKey: null, claimedAt: null, requestId: null, requestVersion: null, deliveredAt: null, deliveredBy: null };
    pickups.unshift(p);
    return wait(p);
  }
  if (route === "/pickups/claim") {
    const p = pickups.find((x) => x.pickupId === body.pickupId);
    const r = requests.find((x) => x.requestId === body.requestId);
    if (!p || !r) fail(404, "Not found");
    if (p.status !== "available") fail(409, "Someone just claimed this bundle.");
    if (r.status !== "open") fail(409, "This request is no longer open.");
    const newClaimed = (r.claimedQuantity ?? 0) + p.quantity;
    if (newClaimed > r.quantity) fail(409, "Pickup quantity exceeds the remaining shelter requirement");
    r.claimedQuantity = newClaimed;
    r.status = newClaimed >= r.quantity ? "fulfilled" : "open";
    r.updatedAt = now;
    const cleanVol = String(body.volunteerName || "").trim();
    const cleanTeam = typeof body.teamName === "string" && body.teamName.trim() ? body.teamName.trim() : null;
    Object.assign(p, { status: "claimed", claimedBy: cleanVol, teamName: cleanTeam, claimedAt: now,
      requestId: r.requestId, requestVersion: r.version });
    return wait({
      message: "Pickup claimed successfully",
      pickupId: p.pickupId,
      volunteerName: cleanVol,
      claimedBy: cleanVol,
      teamName: cleanTeam,
      requestId: r.requestId,
      pickupQuantity: p.quantity,
      requestStatus: r.status,
      claimedQuantity: r.claimedQuantity,
    });
  }
  if (route === "/pickups/deliver") {
    const p = pickups.find((x) => x.pickupId === body.pickupId);
    if (!p) fail(404, "Not found");
    if (p.status !== "claimed") fail(409, "This bundle is not in claimed status.");
    const sameVol = p.claimedBy?.trim().toLowerCase() === String(body.volunteerName || "").trim().toLowerCase();
    const sameTeam = body.teamName && p.teamName && p.teamName.trim().toLowerCase() === body.teamName.trim().toLowerCase();
    if (!sameVol && !sameTeam) fail(403, "Only the volunteer who claimed this pickup can mark it as delivered");
    const cleanVol = String(body.volunteerName || "").trim();
    Object.assign(p, { status: "delivered", deliveredAt: now, deliveredBy: cleanVol });
    return wait({
      message: "Pickup delivered successfully",
      pickupId: p.pickupId,
      volunteerName: cleanVol,
      status: "delivered",
      deliveredAt: now,
      deliveredBy: cleanVol,
      claimedBy: p.claimedBy,
      teamName: p.teamName ?? null,
      requestId: p.requestId ?? null,
      itemType: p.itemType,
      quantity: p.quantity,
    });
  }
  if (route === "/requests" && method === "GET") {
    const st = q.status || "open";
    return wait({ requests: requests.filter((r) =>
      (st === "all" || r.status === st) &&
      (!q.shelterName || r.shelterName === q.shelterName) &&
      (!q.itemType || r.itemType === q.itemType)) });
  }
  if (route === "/requests" && method === "POST") {
    const r = { requestId: crypto.randomUUID(), ...body, claimedQuantity: 0, status: "open", version: 1, createdAt: now, updatedAt: now };
    requests.unshift(r);
    return wait({ message: "Request created", request: r });
  }
  if (route.startsWith("/requests/") && method === "PUT") {
    const r = requests.find((x) => x.requestId === route.split("/")[2]);
    if (!r) fail(404, "Not found");
    if (r.status === "cancelled") fail(409, "This request is already cancelled.");
    const claimed = r.claimedQuantity ?? 0;
    if (body.quantity !== undefined) {
      if (!Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 500) fail(400, "Quantity must be between 1 and 500");
      if (body.quantity < claimed && body.status !== "cancelled") fail(409, `Quantity cannot be reduced below the already claimed quantity (${claimed})`);
      r.quantity = body.quantity;
      r.status = claimed >= body.quantity ? "fulfilled" : "open";
    }
    if (body.neededBy !== undefined) r.neededBy = body.neededBy;
    if (body.status === "cancelled") r.status = "cancelled";
    r.version += 1;
    r.updatedAt = now;
    const affectedPickups = r.status === "cancelled" ? pickups.filter((p) => p.requestId === r.requestId && p.status === "claimed") : [];
    const hasRedirect = r.status === "cancelled" && affectedPickups.length > 0;
    return wait({ request: r, redirectRequired: hasRedirect, needsRedirect: hasRedirect, affectedPickups, redirectSuggestions: [] });
  }
  fail(404, "Unknown route");
}

async function request(path, options = {}) {
  if (USE_MOCK) return mockRequest(path, options);
  if (!BASE) throw new Error("API URL is not set yet (VITE_API_URL)");
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error("Can't reach the server. Check your connection and try again.");
    }
    throw err;
  }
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

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
};

const post = (path, body) => request(path, { method: "POST", body: JSON.stringify(body) });

export const listPickups = (params = {}) => request(`/pickups${qs(params)}`);
export const createPickup = (body) => post("/pickups", body);
export const claimPickup = (body) => post("/pickups/claim", body);
export const deliverPickup = (body) => post("/pickups/deliver", body);
export const reassignPickup = ({ requestId, ...rest }) =>
  post("/pickups/reassign", { ...rest, newRequestId: requestId });
export const listRequests = (params = {}) => request(`/requests${qs(params)}`);
export const createRequest = (body) => post("/requests", body);
export const updateRequest = (id, body) =>
  request(`/requests/${id}`, { method: "PUT", body: JSON.stringify(body) });