import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import toast from "react-hot-toast";
import { listRequests, listPickups, createRequest, updateRequest } from "../api";
import PageShell from "../components/PageShell";
import Progress from "../components/Progress";
import { urgency, sortRequests, sameName, normName, fmtWhen } from "../utils";

const empty = { itemType: "blanket", quantity: "", area: "", neededBy: "" };
const STATUS_CHIPS = ["all", "open", "fulfilled", "cancelled"];

export default function Shelter() {
  const stored = localStorage.getItem("shelterName") || "";
  const [shelterName, setShelterName] = useState(stored);
  const [savedName, setSavedName] = useState(stored);
  const [view, setView] = useState("mine");
  const [statusFilter, setStatusFilter] = useState("all");
  const [form, setForm] = useState(empty);
  const [allRequests, setAllRequests] = useState([]);
  const [pickupsByReq, setPickupsByReq] = useState({});
  const [pickupsWarn, setPickupsWarn] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reqSeq = useRef(0);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    if (!loadedOnce.current) setLoading(true);
    try {
      const [reqRes, pickRes] = await Promise.allSettled([
        listRequests({ status: "all" }),
        listPickups({ status: "all" }),
      ]);
      if (seq !== reqSeq.current) return;

      if (reqRes.status === "rejected") {
        setError(reqRes.reason?.message || "Couldn't load requests");
      } else {
        setAllRequests(reqRes.value.requests ?? []);
        setError("");
      }

      if (pickRes.status === "fulfilled") {
        const grouped = {};
        for (const p of pickRes.value.pickups ?? []) {
          if (!p.requestId) continue;
          (grouped[p.requestId] ||= []).push(p);
        }
        setPickupsByReq(grouped);
        setPickupsWarn("");
      } else {
        setPickupsWarn("Couldn't load volunteer details right now.");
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
    if (trimmed) localStorage.setItem("shelterName", trimmed);
    else localStorage.removeItem("shelterName");
  }, []);

  useEffect(() => {
    const trimmed = shelterName.trim();
    if (trimmed === savedName) return;
    const t = setTimeout(() => applyName(trimmed), 500);
    return () => clearTimeout(t);
  }, [shelterName, savedName, applyName]);

  const shelterOptions = useMemo(() => {
    const seen = new Map();
    for (const r of allRequests) {
      const k = normName(r.shelterName);
      if (k && !seen.has(k)) seen.set(k, r.shelterName);
    }
    return [...seen.values()];
  }, [allRequests]);

  const visible = useMemo(() => {
    const base = view === "mine"
      ? (savedName ? allRequests.filter((r) => sameName(r.shelterName, savedName)) : [])
      : allRequests;
    const filtered = view === "mine" && statusFilter !== "all"
      ? base.filter((r) => r.status === statusFilter)
      : base;
    return sortRequests(filtered);
  }, [allRequests, view, savedName, statusFilter]);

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
      applyName(name);
      toast.success("Request posted!");
      setForm(empty);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell title="Shelter requests">
      <div className="glass p-4 mb-4 space-y-2">
        <label className="block text-sm font-medium">Your shelter</label>
        <div className="flex gap-2">
          <input
            className="field flex-1"
            list="shelter-names"
            placeholder="Enter shelter name"
            maxLength={60}
            value={shelterName}
            onChange={(e) => setShelterName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyName(shelterName); } }}
          />
          <button type="button" onClick={() => applyName(shelterName)} className="btn !w-auto px-4">
            Show my requests
          </button>
        </div>
        <datalist id="shelter-names">
          {shelterOptions.map((n) => <option key={n} value={n} />)}
        </datalist>
      </div>

      <form onSubmit={submit} className="glass p-4 mb-6 space-y-3">
        <h2 className="text-sm font-semibold">Post a new request</h2>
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

      {view === "mine" && savedName && (
        <div className="flex flex-wrap gap-2 mb-3">
          {STATUS_CHIPS.map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`text-xs px-3 py-1 rounded-full capitalize ${statusFilter === s ? "bg-sky-400/30 text-sky-100" : "bg-white/10 text-slate-300"}`}>
              {s}
            </button>
          ))}
        </div>
      )}

      <h2 className="text-lg font-semibold mb-2">
        {view === "all" ? "All shelter requests" : savedName ? `Requests from ${savedName}` : "Your requests"}
      </h2>

      {loading && <p className="muted">Loading…</p>}
      {error && <p className="text-red-300">Couldn't load requests: {error}</p>}
      {pickupsWarn && <p className="text-xs text-yellow-200 mb-2">{pickupsWarn}</p>}
      {!loading && !error && view === "mine" && !savedName && <p className="muted">Enter your shelter name above or post a request to see it here.</p>}
      {!loading && !error && (view === "all" || savedName) && visible.length === 0 && <p className="muted">No requests found.</p>}
      {visible.map((r) => (
        <RequestRow
          key={r.requestId}
          r={r}
          pickups={pickupsByReq[r.requestId] ?? []}
          canEdit={sameName(r.shelterName, savedName)}
          showName={view === "all"}
          onChanged={load}
        />
      ))}
    </PageShell>
  );
}

function RequestRow({ r, pickups, canEdit, showName, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState(r.quantity);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [redirectNotice, setRedirectNotice] = useState("");

  const claimed = r.claimedQuantity ?? 0;

  async function save(body, okMsg) {
    setBusy(true);
    try {
      const res = await updateRequest(r.requestId, body);
      toast.success(okMsg);
      setEditing(false);
      setConfirming(false);
      if (res.redirectRequired && res.affectedPickups?.length) {
        const names = res.affectedPickups.map((p) => p.claimedBy).filter(Boolean).join(", ");
        setRedirectNotice(`Volunteers affected (${names}) will be asked to redirect their bundles.`);
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  function startEdit() {
    setQty(r.quantity);
    setEditing(true);
  }

  function saveQty() {
    const n = Number(qty);
    if (!Number.isInteger(n) || n < Math.max(1, claimed) || n > 500) {
      return toast.error(`Quantity must be a whole number from ${Math.max(1, claimed)} to 500`);
    }
    save({ quantity: n }, "Request updated");
  }

  const open = r.status === "open";
  const fulfilled = r.status === "fulfilled";
  const u = urgency(r.neededBy);

  const deliveredCount = pickups.filter((p) => p.status === "delivered").length;
  const onWayCount = pickups.filter((p) => p.status === "claimed").length;
  const teams = new Set(pickups.map((p) => normName(p.teamName)).filter(Boolean)).size;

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

      {pickups.length > 0 && (
        <div className="mt-3 pt-2 border-t border-white/10 space-y-1">
          <div className="text-xs font-semibold text-sky-200">
            Who's helping · {pickups.length} volunteer{pickups.length === 1 ? "" : "s"} ({teams} team{teams === 1 ? "" : "s"}) · {deliveredCount} delivered · {onWayCount} on the way
          </div>
          {pickups.map((p) => (
            <div key={p.pickupId} className="text-xs muted flex flex-wrap gap-1 items-center">
              <span className="text-slate-200 font-medium">{p.claimedBy}</span>
              {p.teamName && <span className="px-1.5 py-0.5 rounded bg-sky-400/20 text-sky-200">{p.teamName}</span>}
              <span>· {p.quantity} × {p.itemType} ·</span>
              {p.status === "delivered"
                ? <span>Delivered by {p.deliveredBy ?? p.claimedBy} - {fmtWhen(p.deliveredAt)}</span>
                : <span>Claimed {fmtWhen(p.claimedAt)} - on the way</span>}
            </div>
          ))}
        </div>
      )}

      {redirectNotice && (
        <p className="text-xs text-yellow-200 mt-2">{redirectNotice}</p>
      )}

      {canEdit && (open || fulfilled) && !editing && !confirming && (
        <div className="flex gap-2 mt-3">
          <button onClick={startEdit} className="btn btn-ghost">Edit quantity</button>
          {open && <button onClick={() => setConfirming(true)} className="btn btn-ghost">Cancel request</button>}
        </div>
      )}
      {editing && (
        <div className="mt-3 space-y-1">
          <div className="flex gap-2">
            <input className="field !w-24" type="number" min={Math.max(1, claimed)} max="500" value={qty} onChange={(e) => setQty(e.target.value)} />
            <button disabled={busy} onClick={saveQty} className="btn">Save</button>
            <button disabled={busy} onClick={() => setEditing(false)} className="btn btn-ghost">Back</button>
          </div>
          {claimed > 0 && <p className="text-xs muted">{claimed} already claimed, can't go below</p>}
        </div>
      )}
      {confirming && (
        <div className="flex gap-2 mt-3 items-center">
          <span className="text-sm">Cancel this request?</span>
          <button disabled={busy} onClick={() => save({ status: "cancelled" }, "Request cancelled")} className="btn">Yes, cancel</button>
          <button disabled={busy} onClick={() => setConfirming(false)} className="btn btn-ghost">No</button>
        </div>
      )}
    </div>
  );
}
