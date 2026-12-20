import { useEffect, useState, useCallback } from "react";
import toast from "react-hot-toast";
import { listRequests, createRequest, updateRequest } from "../api";
import PageShell from "../components/PageShell";
import Progress from "../components/Progress";
import { urgency, sortRequests } from "../utils";

const empty = { itemType: "blanket", quantity: "", area: "", neededBy: "" };

export default function Shelter() {
  const stored = localStorage.getItem("shelterName") || "";
  const [shelterName, setShelterName] = useState(stored);
  const [savedName, setSavedName] = useState(stored);
  const [view, setView] = useState("mine");
  const [form, setForm] = useState(empty);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (view === "mine" && !savedName) return;
    setLoading(true);
    try {
      const params = view === "mine" ? { status: "all", shelterName: savedName } : { status: "all" };
      const d = await listRequests(params);
      setItems(d.requests ?? []);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [savedName, view]);

  useEffect(() => { load(); }, [load]);

  async function submit(e) {
    e.preventDefault();
    const name = shelterName.trim();
    const qty = Number(form.quantity);
    if (!name) return toast.error("Enter your shelter name");
    if (!Number.isInteger(qty) || qty < 1 || qty > 500) return toast.error("Quantity must be a whole number from 1 to 500");
    if (!form.area.trim()) return toast.error("Enter the area");
    if (!form.neededBy || new Date(form.neededBy) <= new Date()) return toast.error("Pick a future date and time");
    setBusy(true);
    try {
      await createRequest({
        shelterName: name,
        itemType: form.itemType,
        quantity: qty,
        area: form.area.trim(),
        neededBy: new Date(form.neededBy).toISOString(),
      });
      localStorage.setItem("shelterName", name);
      toast.success("Request posted!");
      setForm(empty);
      if (name === savedName) load(); else setSavedName(name);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell title="Shelter requests">
      <form onSubmit={submit} className="glass p-4 mb-6 space-y-3">
        <input className="field" placeholder="Shelter name" maxLength={60} value={shelterName} onChange={(e) => setShelterName(e.target.value)} />
        <select className="field" value={form.itemType} onChange={(e) => setForm({ ...form, itemType: e.target.value })}>
          <option value="blanket">Blankets</option>
          <option value="jacket">Jackets</option>
        </select>
        <input className="field" type="number" min="1" max="500" placeholder="Quantity needed" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
        <input className="field" placeholder="Area (e.g. Shahpura)" maxLength={60} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
        <label className="block text-sm muted">Needed by
          <input className="field mt-1" type="datetime-local" value={form.neededBy} onChange={(e) => setForm({ ...form, neededBy: e.target.value })} />
        </label>
        <button disabled={busy} className="btn">{busy ? "Posting…" : "Post request"}</button>
      </form>

      <div className="flex gap-2 mb-3">
        <button onClick={() => setView("mine")} className={`btn !w-auto px-4 ${view === "mine" ? "" : "btn-ghost"}`}>My requests</button>
        <button onClick={() => setView("all")} className={`btn !w-auto px-4 ${view === "all" ? "" : "btn-ghost"}`}>All requests</button>
      </div>
      <h2 className="text-lg font-semibold mb-2">
        {view === "all" ? "All shelter requests" : savedName ? `Requests from ${savedName}` : "Your requests"}
      </h2>

      {loading && <p className="muted">Loading…</p>}
      {error && <p className="text-red-300">Couldn't load requests: {error}</p>}
      {!loading && !error && view === "mine" && !savedName && <p className="muted">Post your first request to see it here.</p>}
      {!loading && !error && (view === "all" || savedName) && items.length === 0 && <p className="muted">No requests yet.</p>}
      {sortRequests(items).map((r) => (
        <RequestRow key={r.requestId} r={r} canEdit={r.shelterName === savedName} showName={view === "all"} onChanged={load} />
      ))}
    </PageShell>
  );
}

function RequestRow({ r, canEdit, showName, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState(r.quantity);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(body, okMsg) {
    setBusy(true);
    try {
      await updateRequest(r.requestId, body);
      toast.success(okMsg);
      setEditing(false);
      setConfirming(false);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  function saveQty() {
    const n = Number(qty);
    if (!Number.isInteger(n) || n < 1 || n > 500) return toast.error("Quantity must be a whole number from 1 to 500");
    save({ quantity: n }, "Request updated");
  }

  const open = r.status === "open";
  const u = urgency(r.neededBy);
  return (
    <div className="glass p-4 mb-3">
      {showName && <div className="text-sm font-semibold mb-1">{r.shelterName}</div>}
      <div className="flex justify-between items-center">
        <div className="font-semibold capitalize">{r.quantity} × {r.itemType}</div>
        <span className={`text-xs px-2 py-1 rounded-full ${open ? "bg-green-400/25 text-green-200" : "bg-white/15 text-slate-200"}`}>{r.status}</span>
      </div>
      <div className="text-sm muted">{r.area} · {new Date(r.neededBy).toLocaleString()}</div>
      {open && <span className={`inline-block text-xs px-2 py-1 rounded-full mt-1 ${u.cls}`}>{u.icon} {u.label}</span>}
      <Progress r={r} />
      <div className="text-xs text-sky-300/70 mt-1">Edit version {r.version}</div>

      {open && canEdit && !editing && !confirming && (
        <div className="flex gap-2 mt-3">
          <button onClick={() => setEditing(true)} className="btn btn-ghost">Edit quantity</button>
          <button onClick={() => setConfirming(true)} className="btn btn-ghost">Cancel request</button>
        </div>
      )}
      {editing && (
        <div className="flex gap-2 mt-3">
          <input className="field !w-24" type="number" min="1" max="500" value={qty} onChange={(e) => setQty(e.target.value)} />
          <button disabled={busy} onClick={saveQty} className="btn">Save</button>
          <button onClick={() => setEditing(false)} className="btn btn-ghost !w-auto px-4">Back</button>
        </div>
      )}
      {confirming && (
        <div className="flex gap-2 mt-3 items-center">
          <span className="text-sm flex-1">Cancel this request?</span>
          <button disabled={busy} onClick={() => save({ status: "cancelled" }, "Request cancelled")} className="btn btn-red !w-auto px-4">Yes, cancel</button>
          <button onClick={() => setConfirming(false)} className="btn btn-ghost !w-auto px-4">No</button>
        </div>
      )}
    </div>
  );
}