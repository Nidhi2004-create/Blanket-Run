import ShelterPicker from "../components/ShelterPicker";
import { urgency, sortRequests } from "../utils";
import Progress from "../components/Progress";
import { useEffect, useState, useCallback } from "react";
import toast from "react-hot-toast";
import { listPickups, listRequests, claimPickup, deliverPickup, reassignPickup} from "../api";
import PageShell from "../components/PageShell";
import TiltCard from "../components/TiltCard";
const TAB_LABELS = { available: "Available Pickups", requests: "Open Requests", mine: "My Pickups" };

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

  function switchVolunteer() {
  localStorage.removeItem("volunteerName");
  setName("");
  setMine([]);
  setTab("available");
}

  if (!name) {
    return <NamePrompt onSave={(n) => { localStorage.setItem("volunteerName", n); setName(n); }} />;
  }

  return (
  <PageShell title={`Hi, ${name}`}>
    <div className="flex items-center justify-between mb-4 text-sm">
  <span className="muted">Volunteering as <strong className="text-white">{name}</strong></span>
  <button onClick={switchVolunteer} className="home-btn">Switch volunteer</button>
</div>
    <div className="flex flex-wrap gap-2 mb-4">
  {Object.keys(TAB_LABELS).map((t) => (
    <button key={t} onClick={() => setTab(t)}
      className={`btn !w-auto px-4 ${tab === t ? "" : "btn-ghost"}`}>
      {TAB_LABELS[t]}
    </button>
  ))}
</div>

    {loading && <p className="muted">Loading…</p>}
    {error && <p className="text-red-300">Couldn't load data: {error}</p>}

    {tab === "available" && !loading && !error && (
      available.length === 0
        ? <p className="muted">No pickups right now. Check back soon.</p>
        : available.map((p) => (
            <PickupCard key={p.pickupId} p={p} requests={requests} name={name} onChanged={load} />
          ))
    )}

    {tab === "requests" && !loading && !error && <RequestsTab requests={requests} />}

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
  const matching = sortRequests(requests.filter((r) => r.status === "open" && r.itemType === p.itemType));
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);

  async function claim() {
    setBusy(true);
    try {
      await claimPickup({ pickupId: p.pickupId, volunteerName: name, requestId });
      toast.success("Claimed! Check My Pickups.");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  return (
    <div className="glass p-4 mb-3">
      <div className="font-semibold capitalize">{p.quantity} × {p.itemType}</div>
      <div className="text-sm muted">{p.collectionPoint} · {p.area}</div>
      <ShelterPicker
  value={requestId}
  onChange={setRequestId}
  placeholder="Deliver to which shelter?"
  options={matching.map((r) => {
    const left = r.quantity - (r.claimedQuantity ?? 0);
    const u = urgency(r.neededBy);
    return {
      value: r.requestId,
      icon: u.icon,
      title: r.shelterName,
      sub: `${r.area} · ${r.claimedQuantity ?? 0}/${r.quantity} covered · ${u.label}`,
      disabled: left < p.quantity,
      note: left < p.quantity ? "too small for this bundle" : "",
    };
  })}
/>
      <button disabled={!requestId || busy} onClick={claim} className="btn mt-3">
        {busy ? "Claiming…" : "Claim"}
      </button>
    </div>
  );
}

function MyPickupCard({ p, requests, name, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [target, setTarget] = useState("");
  const req = requests.find((r) => r.requestId === p.requestId);
  const cancelled = p.status === "claimed" && req?.status === "cancelled";
  const changed = p.status === "claimed" && req && req.status !== "cancelled" && req.version !== p.requestVersion;

  const options = requests
    .filter((r) =>
      r.status === "open" &&
      r.itemType === p.itemType &&
      r.requestId !== p.requestId &&
      r.quantity - (r.claimedQuantity ?? 0) >= p.quantity)
    .sort((a, b) => (b.area === p.area) - (a.area === p.area) || new Date(a.neededBy) - new Date(b.neededBy));

  async function deliver() {
    setBusy(true);
    try {
      await deliverPickup({ pickupId: p.pickupId, volunteerName: name });
      toast.success(`You kept ${p.quantity} people warm tonight 🧣`, { duration: 5000 });
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  async function redirect() {
    setBusy(true);
    try {
      await reassignPickup({ pickupId: p.pickupId, volunteerName: name, requestId: target });
      toast.success("Redirected to the new shelter!");
      setRedirecting(false);
      setTarget("");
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
          ⚠️ The shelter updated this request. Check the details before delivering.
        </div>
      )}
      {cancelled && (
        <div className="bg-red-400/20 border border-red-300 text-red-100 rounded-lg p-2 mb-3 text-sm">
          ❌ The shelter cancelled this request. Your bundle can still help someone else.
        </div>
      )}

      <div className="flex justify-between items-center">
        <div className="font-semibold capitalize">{p.quantity} × {p.itemType}</div>
        <span className={`text-xs px-2 py-1 rounded-full ${p.status === "delivered" ? "bg-green-400/25 text-green-200" : "bg-sky-400/25 text-sky-100"}`}>{p.status}</span>
      </div>
      <div className="text-sm muted">{p.collectionPoint} → {req ? `${req.shelterName}, {req && <Progress r={req} />}, ${req.area}` : "shelter"}</div>

      {cancelled && !redirecting && (
        <button onClick={() => setRedirecting(true)} className="btn mt-3">Redirect to another shelter</button>
      )}

      {cancelled && redirecting && (
        options.length === 0 ? (
          <div className="mt-3">
            <p className="muted text-sm">No other open shelter can take {p.quantity} {p.itemType}s right now.</p>
            <button onClick={() => setRedirecting(false)} className="btn btn-ghost mt-2">Back</button>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <ShelterPicker
  value={target}
  onChange={setTarget}
  options={options.map((r) => {
    const left = r.quantity - (r.claimedQuantity ?? 0);
    const u = urgency(r.neededBy);
    return {
      value: r.requestId,
      icon: u.icon,
      title: r.shelterName,
      sub: `${r.area} · needs ${left} · ${u.label}`,
      note: r.area === p.area ? "same area" : "",
    };
  })}
/>
            {requestId && (() => {
  const r = requests.find((x) => x.requestId === requestId);
  return r ? (
    <p className="text-xs muted mt-2">
      {r.shelterName}, {r.area} · needs {r.quantity - (r.claimedQuantity ?? 0)} of {r.quantity} {r.itemType}s · {urgency(r.neededBy).label}
    </p>
  ) : null;
})()}
            <div className="flex gap-2">
              <button disabled={!target || busy} onClick={redirect} className="btn">{busy ? "Redirecting…" : "Confirm"}</button>
              <button onClick={() => setRedirecting(false)} className="btn btn-ghost !w-auto px-4">Back</button>
            </div>
          </div>
        )
      )}

      {p.status === "claimed" && !cancelled && (
        <button disabled={busy} onClick={deliver} className="btn btn-green mt-3">
          {busy ? "Saving…" : "Mark Delivered"}
        </button>
      )}
    </div>
  );
}


function RequestsTab({ requests }) {
  const [area, setArea] = useState("all");
  const open = sortRequests(requests.filter((r) => r.status === "open"));
  const areas = [...new Set(open.map((r) => r.area))];
  const shown = area === "all" ? open : open.filter((r) => r.area === area);

  return (
    <div>
      <select className="field mb-3" value={area} onChange={(e) => setArea(e.target.value)}>
        <option value="all">All areas</option>
        {areas.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      {shown.length === 0 ? (
        <p className="muted">No open requests right now.</p>
      ) : (
        shown.map((r) => {
          const u = urgency(r.neededBy);
          const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.shelterName}, ${r.area}`)}`;
          return (
            <div key={r.requestId} className="glass p-4 mb-3">
              <div className="flex justify-between items-center gap-2">
                <div className="font-semibold">{r.shelterName}</div>
                <span className={`text-xs px-2 py-1 rounded-full ${u.cls}`}>{u.icon} {u.label}</span>
              </div>
              <div className="text-sm muted capitalize">{r.quantity} {r.itemType}s · {r.area}</div>
              <Progress r={r} />
              <a href={maps} target="_blank" rel="noreferrer" className="btn btn-ghost mt-3 block text-center">📍 Directions</a>
            </div>
          );
        })
      )}
    </div>
  );
}