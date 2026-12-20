import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import toast from "react-hot-toast";
import { listPickups, listRequests, createPickup } from "../api";
import PageShell from "../components/PageShell";
import { sameName, normName, fmtWhen } from "../utils";

const empty = { itemType: "blanket", quantity: "", area: "" };

export default function CollectionPoint() {
  const stored = localStorage.getItem("collectionPoint") || "";
  const [name, setName] = useState(stored);
  const [savedName, setSavedName] = useState(stored);
  const [form, setForm] = useState(empty);
  const [allPickups, setAllPickups] = useState([]);
  const [reqById, setReqById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reqSeq = useRef(0);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    if (!loadedOnce.current) setLoading(true);
    try {
      const [pickRes, reqRes] = await Promise.allSettled([
        listPickups({ status: "all" }),
        listRequests({ status: "all" }),
      ]);
      if (seq !== reqSeq.current) return;

      if (pickRes.status === "rejected") {
        setError(pickRes.reason?.message || "Couldn't load bundles");
      } else {
        setAllPickups(pickRes.value.pickups ?? []);
        setError("");
      }

      if (reqRes.status === "fulfilled") {
        const map = {};
        for (const r of reqRes.value.requests ?? []) map[r.requestId] = r;
        setReqById(map);
      }
      loadedOnce.current = true;
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  const applyName = useCallback((raw) => {
    const trimmed = raw.trim();
    setSavedName(trimmed);
    if (trimmed) localStorage.setItem("collectionPoint", trimmed);
    else localStorage.removeItem("collectionPoint");
  }, []);

  useEffect(() => {
    const trimmed = name.trim();
    if (trimmed === savedName) return;
    const t = setTimeout(() => applyName(trimmed), 500);
    return () => clearTimeout(t);
  }, [name, savedName, applyName]);

  const cpOptions = useMemo(() => {
    const seen = new Map();
    for (const p of allPickups) {
      const k = normName(p.collectionPoint);
      if (k && !seen.has(k)) seen.set(k, p.collectionPoint);
    }
    return [...seen.values()];
  }, [allPickups]);

  const items = useMemo(
    () => (savedName ? allPickups.filter((p) => sameName(p.collectionPoint, savedName)) : []),
    [allPickups, savedName],
  );

  const summary = useMemo(() => {
    let available = 0, claimed = 0, delivered = 0, itemsDelivered = 0;
    for (const p of items) {
      if (p.status === "available") available++;
      else if (p.status === "claimed") claimed++;
      else if (p.status === "delivered") {
        delivered++;
        itemsDelivered += Number(p.quantity) || 0;
      }
    }
    return { total: items.length, available, claimed, delivered, itemsDelivered };
  }, [items]);

  async function submit(e) {
    e.preventDefault();
    const cp = name.trim();
    const qty = Number(form.quantity);
    if (!cp) return toast.error("Enter your collection point name");
    if (!Number.isInteger(qty) || qty < 1 || qty > 500) return toast.error("Quantity must be a whole number from 1 to 500");
    if (!form.area.trim()) return toast.error("Enter the area");
    setBusy(true);
    try {
      await createPickup({ itemType: form.itemType, quantity: qty, collectionPoint: cp, area: form.area.trim() });
      applyName(cp);
      toast.success("Bundle added!");
      setForm(empty);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell title="Collection point">
      <div className="glass p-4 mb-4 space-y-2">
        <label className="block text-sm font-medium">Your collection point</label>
        <div className="flex gap-2">
          <input
            className="field flex-1"
            list="cp-names"
            placeholder="Enter collection point name"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyName(name); } }}
          />
          <button type="button" onClick={() => applyName(name)} className="btn !w-auto px-4">
            Show my bundles
          </button>
        </div>
        <datalist id="cp-names">
          {cpOptions.map((n) => <option key={n} value={n} />)}
        </datalist>
      </div>

      <form onSubmit={submit} className="glass p-4 mb-6 space-y-3">
        <h2 className="text-sm font-semibold">Add a bundle</h2>
        <select className="field" value={form.itemType} onChange={(e) => setForm({ ...form, itemType: e.target.value })}>
          <option value="blanket">Blankets</option>
          <option value="jacket">Jackets</option>
        </select>
        <input className="field" type="number" min="1" max="500" placeholder="Quantity in the bundle" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
        <input className="field" placeholder="Area (e.g. Arera Colony)" maxLength={60} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
        <button disabled={busy} className="btn">{busy ? "Adding…" : "Add bundle"}</button>
      </form>

      <h2 className="text-lg font-semibold mb-2">{savedName ? `Bundles from ${savedName}` : "Your bundles"}</h2>

      {savedName && items.length > 0 && (
        <div className="glass p-3 mb-3 flex flex-wrap gap-3 text-xs muted">
          <span>Total: <strong className="text-slate-100">{summary.total}</strong></span>
          <span>Available: <strong className="text-slate-100">{summary.available}</strong></span>
          <span>Claimed: <strong className="text-slate-100">{summary.claimed}</strong></span>
          <span>Delivered: <strong className="text-slate-100">{summary.delivered}</strong></span>
          <span>Items delivered: <strong className="text-slate-100">{summary.itemsDelivered}</strong></span>
        </div>
      )}

      {loading && <p className="muted">Loading…</p>}
      {error && <p className="text-red-300">Couldn't load bundles: {error}</p>}
      {!loading && !error && savedName && items.length === 0 && <p className="muted">No bundles yet.</p>}
      {!savedName && <p className="muted">Enter your collection point name above or add a bundle to see it here.</p>}
      {items.map((p) => {
        const req = p.requestId ? reqById[p.requestId] : null;
        const shelterName = req?.shelterName || "a shelter";
        let statusLine = "Waiting for a volunteer";
        if (p.status === "claimed") {
          const teamPart = p.teamName ? ` (Team ${p.teamName})` : "";
          const areaPart = req?.area ? `, ${req.area}` : "";
          statusLine = `Claimed by ${p.claimedBy}${teamPart} - ${fmtWhen(p.claimedAt)} - delivering to ${shelterName}${areaPart}`;
        } else if (p.status === "delivered") {
          statusLine = `Delivered by ${p.deliveredBy ?? p.claimedBy} to ${shelterName} - ${fmtWhen(p.deliveredAt)}`;
        }

        return (
          <div key={p.pickupId} className="glass p-4 mb-3">
            <div className="flex justify-between items-center">
              <div className="font-semibold capitalize">{p.quantity} × {p.itemType}</div>
              <span className="text-xs px-2 py-1 rounded-full bg-sky-400/25 text-sky-100">{p.status}</span>
            </div>
            <div className="text-sm muted">{p.area}</div>
            <div className="text-xs text-slate-200 mt-1">{statusLine}</div>
          </div>
        );
      })}
    </PageShell>
  );
}
