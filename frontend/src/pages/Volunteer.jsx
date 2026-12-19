import { useEffect, useState, useCallback } from "react";
import toast from "react-hot-toast";
import { listPickups, listRequests, claimPickup, deliverPickup } from "../api";
import PageShell from "../components/PageShell";
import TiltCard from "../components/TiltCard";

export default function Volunteer() {
  const [name, setName] = useState(localStorage.getItem("volunteerName") || "");
  const [tab, setTab] = useState("available");
  const [available, setAvailable] = useState([]);
  const [mine, setMine] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [a, r] = await Promise.all([
        listPickups({ status: "available" }),
        listRequests({ status: "all" }),
      ]);
      setAvailable(a.pickups ?? []);
      setRequests(r.requests ?? []);
      if (name) {
        const m = await listPickups({ status: "all", claimedBy: name });
        setMine(m.pickups ?? []);
      }
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [name]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  if (!name) {
    return <NamePrompt onSave={(n) => { localStorage.setItem("volunteerName", n); setName(n); }} />;
  }

  return (
    <PageShell title={`🧣 Hi, ${name}`}>
      <div className="flex gap-2 mb-4">
        {["available", "mine"].map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`btn !w-auto px-4 ${tab === t ? "" : "btn-ghost"}`}>
            {t === "available" ? "Available Pickups" : "My Pickups"}
          </button>
        ))}
      </div>

      {loading && <p className="muted">Loading…</p>}
      {error && <p className="text-red-300">Couldn't load data: {error}</p>}

      {tab === "available" && !loading && !error && (
        available.length === 0
          ? <p className="muted">No pickups right now. Check back soon.</p>
          : available.map((p) => (
              <TiltCard key={p.pickupId} max={4}>
                <PickupCard p={p} requests={requests} name={name} onChanged={load} />
              </TiltCard>
            ))
      )}

      {tab === "mine" && !loading && !error && (
        mine.length === 0
          ? <p className="muted">You haven't claimed anything yet.</p>
          : mine.map((p) => (
              <MyPickupCard key={p.pickupId} p={p} requests={requests} name={name} onChanged={load} />
            ))
      )}
    </PageShell>
  );
}

function NamePrompt({ onSave }) {
  const [v, setV] = useState("");
  return (
    <PageShell title="🧣 Volunteer">
      <div className="glass p-5 max-w-sm">
        <h2 className="text-lg font-semibold mb-3">What's your name?</h2>
        <input className="field mb-3" value={v} onChange={(e) => setV(e.target.value)} placeholder="e.g. Ravi" maxLength={60} />
        <button disabled={!v.trim()} onClick={() => onSave(v.trim())} className="btn">Continue</button>
      </div>
    </PageShell>
  );
}

function PickupCard({ p, requests, name, onChanged }) {
  const matching = requests.filter((r) => r.status === "open" && r.itemType === p.itemType);
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);

  async function claim() {
    setBusy(true);
    try {
      await claimPickup({ pickupId: p.pickupId, volunteerName: name, requestId });
      toast.success("Claimed! Check My Pickups.");
    } catch (e) {
      toast.error(e.status === 409 ? "Already claimed: " + e.message : e.message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  return (
    <div className="glass p-4 mb-3">
      <div className="font-semibold capitalize">{p.quantity} × {p.itemType}</div>
      <div className="text-sm muted">{p.collectionPoint} · {p.area}</div>
      <select className="field mt-3" value={requestId} onChange={(e) => setRequestId(e.target.value)}>
        <option value="">Deliver to which shelter?</option>
        {matching.map((r) => (
          <option key={r.requestId} value={r.requestId}>{r.shelterName} ({r.area}) needs {r.quantity}</option>
        ))}
      </select>
      <button disabled={!requestId || busy} onClick={claim} className="btn mt-3">
        {busy ? "Claiming…" : "Claim"}
      </button>
    </div>
  );
}

function MyPickupCard({ p, requests, name, onChanged }) {
  const [busy, setBusy] = useState(false);
  const req = requests.find((r) => r.requestId === p.requestId);
  const changed = p.status === "claimed" && req && req.version !== p.requestVersion;

  async function deliver() {
    setBusy(true);
    try {
      await deliverPickup({ pickupId: p.pickupId, volunteerName: name });
      toast.success("Marked as delivered. Thank you!");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  return (
    <div className="glass p-4 mb-3">
      {changed && (
        <div className="bg-yellow-300/20 border border-yellow-300 text-yellow-100 rounded-lg p-2 mb-3 text-sm">
          ⚠️ {req.status === "cancelled" ? "The shelter cancelled this request." : "The shelter updated this request."} Check the details before delivering.
        </div>
      )}
      <div className="flex justify-between items-center">
        <div className="font-semibold capitalize">{p.quantity} × {p.itemType}</div>
        <span className={`text-xs px-2 py-1 rounded-full ${p.status === "delivered" ? "bg-green-400/25 text-green-200" : "bg-sky-400/25 text-sky-100"}`}>{p.status}</span>
      </div>
      <div className="text-sm muted">{p.collectionPoint} → {req ? `${req.shelterName}, ${req.area}` : "shelter"}</div>
      {req && req.quantity !== p.quantity && (
  <div className="text-xs text-yellow-200 mt-1">Shelter now needs {req.quantity}</div>
)}
      {p.status === "claimed" && (
        <button disabled={busy} onClick={deliver} className="btn btn-green mt-3">
          {busy ? "Saving…" : "Mark Delivered"}
        </button>
      )}
    </div>
  );
}