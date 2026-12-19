import { Link } from "react-router-dom";
import { useEffect, useState, useCallback } from "react";
import toast from "react-hot-toast";
import { listPickups, createPickup } from "../api";
import PageShell from "../components/PageShell";

const empty = { itemType: "blanket", quantity: "", area: "" };

export default function CollectionPoint() {
  const stored = localStorage.getItem("collectionPoint") || "";
  const [name, setName] = useState(stored);
  const [savedName, setSavedName] = useState(stored);
  const [form, setForm] = useState(empty);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!savedName) return;
    setLoading(true);
    try {
      const d = await listPickups({ status: "all", collectionPoint: savedName });
      setItems(d.pickups ?? []);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [savedName]);

  useEffect(() => { load(); }, [load]);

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
      localStorage.setItem("collectionPoint", cp);
      toast.success("Bundle added!");
      setForm(empty);
      if (cp === savedName) load(); else setSavedName(cp);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell title="🎁 Collection point">
      <form onSubmit={submit} className="glass p-4 mb-6 space-y-3">
        <input className="field" placeholder="Collection point name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <select className="field" value={form.itemType} onChange={(e) => setForm({ ...form, itemType: e.target.value })}>
          <option value="blanket">Blankets</option>
          <option value="jacket">Jackets</option>
        </select>
        <input className="field" type="number" min="1" max="500" placeholder="Quantity in the bundle" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
        <input className="field" placeholder="Area (e.g. Arera Colony)" maxLength={60} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
        <button disabled={busy} className="btn">{busy ? "Adding…" : "Add bundle"}</button>
      </form>

      <h2 className="text-lg font-semibold mb-2">{savedName ? `Bundles from ${savedName}` : "Your bundles"}</h2>
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="text-red-300">Couldn't load bundles: {error}</p>}
      {!loading && !error && savedName && items.length === 0 && <p className="muted">No bundles yet.</p>}
      {!savedName && <p className="muted">Add your first bundle to see it here.</p>}
      {items.map((p) => (
        <div key={p.pickupId} className="glass p-4 mb-3">
          <div className="flex justify-between items-center">
            <div className="font-semibold capitalize">{p.quantity} × {p.itemType}</div>
            <span className="text-xs px-2 py-1 rounded-full bg-sky-400/25 text-sky-100">{p.status}</span>
          </div>
          <div className="text-sm muted">{p.area}{p.claimedBy ? ` · claimed by ${p.claimedBy}` : ""}</div>
        </div>
      ))}
    </PageShell>
  );
}