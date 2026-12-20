import ShelterPicker from "../components/ShelterPicker";
import { urgency, sortRequests, sameName, normName, fmtWhen } from "../utils";
import Progress from "../components/Progress";
import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import toast from "react-hot-toast";
import {
  listPickups,
  listRequests,
  claimPickup,
  deliverPickup,
  reassignPickup,
} from "../api";
import PageShell from "../components/PageShell";

const TAB_LABELS = {
  available: "Available Pickups",
  requests: "Open Requests",
  mine: "My Pickups",
  team: "My team",
};

export default function Volunteer() {
  const [name, setName] = useState(
    localStorage.getItem("volunteerName") || ""
  );
  const [team, setTeam] = useState(
    localStorage.getItem("volunteerTeam") || ""
  );
  const [editingTeam, setEditingTeam] = useState(false);
  const [teamDraft, setTeamDraft] = useState(team);
  const [tab, setTab] = useState("available");
  const [allPickups, setAllPickups] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);

    try {
      const [a, r] = await Promise.all([
        listPickups({ status: "all" }),
        listRequests({ status: "all" }),
      ]);

      setAllPickups(a.pickups ?? []);
      setRequests(r.requests ?? []);
      setError("");
      loadedOnce.current = true;
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadedOnce.current = false;
    load();

    const t = setInterval(load, 20000);

    const onVisible = () =>
      document.visibilityState === "visible" && load();

    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, name]);

  function switchVolunteer() {
    localStorage.removeItem("volunteerName");
    localStorage.removeItem("volunteerTeam");

    setName("");
    setTeam("");
    setAllPickups([]);
    setTab("available");
  }

  function saveTeam() {
    const clean = teamDraft.trim();

    if (clean) {
      localStorage.setItem("volunteerTeam", clean);
    } else {
      localStorage.removeItem("volunteerTeam");
    }

    setTeam(clean);
    setEditingTeam(false);

    if (!clean && tab === "team") {
      setTab("available");
    }
  }

  const available = useMemo(
    () => allPickups.filter((p) => p.status === "available"),
    [allPickups]
  );

  const mine = useMemo(() => {
    if (!name) return [];

    return allPickups.filter(
      (p) =>
        p.status !== "available" &&
        (sameName(p.claimedBy, name) ||
          (team && sameName(p.teamName, team)))
    );
  }, [allPickups, name, team]);

  const teamPickups = useMemo(() => {
    if (!team) return [];

    return allPickups.filter(
      (p) =>
        p.status !== "available" &&
        sameName(p.teamName, team)
    );
  }, [allPickups, team]);

  if (!name) {
    return (
      <NamePrompt
        onSave={(n, t) => {
          localStorage.setItem("volunteerName", n);

          if (t) {
            localStorage.setItem("volunteerTeam", t);
          } else {
            localStorage.removeItem("volunteerTeam");
          }

          setName(n);
          setTeam(t);
          setTeamDraft(t);
        }}
      />
    );
  }

  const visibleTabs = Object.keys(TAB_LABELS).filter(
    (k) => k !== "team" || Boolean(team)
  );

  return (
    <PageShell title={`Hi, ${name}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="muted">
            Volunteering as{" "}
            <strong className="text-white">{name}</strong>
          </span>

          {team && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-sky-400/20 text-sky-200">
              Team {team}
            </span>
          )}

          {!editingTeam ? (
            <button
              onClick={() => {
                setTeamDraft(team);
                setEditingTeam(true);
              }}
              className="home-btn"
            >
              {team ? "Change team" : "Join team"}
            </button>
          ) : (
            <span className="flex items-center gap-1">
              <input
                className="field !w-36 !py-1 text-xs"
                placeholder="Team name"
                maxLength={40}
                value={teamDraft}
                onChange={(e) => setTeamDraft(e.target.value)}
              />

              <button onClick={saveTeam} className="home-btn">
                Save
              </button>

              <button
                onClick={() => setEditingTeam(false)}
                className="home-btn"
              >
                Cancel
              </button>
            </span>
          )}
        </div>

        <button onClick={switchVolunteer} className="home-btn">
          Switch volunteer
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {visibleTabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`btn !w-auto px-4 ${
              tab === t ? "" : "btn-ghost"
            }`}
          >
            {TAB_LABELS[t]}
          </button>
        ))}
      </div>

      {loading && <p className="muted">Loading…</p>}

      {error && (
        <p className="text-red-300">
          Couldn't load data: {error}
        </p>
      )}

      {tab === "available" && !loading && !error && (
        available.length === 0 ? (
          <p className="muted">
            No pickups right now. Check back soon.
          </p>
        ) : (
          available.map((p) => (
            <PickupCard
              key={p.pickupId}
              p={p}
              requests={requests}
              name={name}
              team={team}
              onChanged={load}
            />
          ))
        )
      )}

      {tab === "requests" && !loading && !error && (
        <RequestsTab requests={requests} />
      )}

      {tab === "mine" && !loading && !error && (
        mine.length === 0 ? (
          <p className="muted">
            You haven't claimed anything yet.
          </p>
        ) : (
          mine.map((p) => (
            <MyPickupCard
              key={p.pickupId}
              p={p}
              requests={requests}
              name={name}
              team={team}
              onChanged={load}
            />
          ))
        )
      )}

      {tab === "team" && team && !loading && !error && (
        <TeamTab team={team} pickups={teamPickups} />
      )}
    </PageShell>
  );
}

function NamePrompt({ onSave }) {
  const [v, setV] = useState("");
  const [t, setT] = useState("");

  return (
    <PageShell title="🧣 Volunteer">
      <div className="glass p-5 max-w-sm space-y-3">
        <h2 className="text-lg font-semibold">
          What's your name?
        </h2>

        <input
          className="field"
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder="e.g. Ravi"
          maxLength={60}
        />

        <div>
          <input
            className="field"
            value={t}
            onChange={(e) => setT(e.target.value)}
            placeholder="Team name (optional)"
            maxLength={40}
          />

          <p className="text-xs muted mt-1">
            Use the same team name as your friends to deliver together
          </p>
        </div>

        <button
          disabled={!v.trim()}
          onClick={() => onSave(v.trim(), t.trim())}
          className="btn"
        >
          Continue
        </button>
      </div>
    </PageShell>
  );
}

function PickupCard({ p, requests, name, team, onChanged }) {
  const matching = sortRequests(
    requests.filter(
      (r) => r.status === "open" && r.itemType === p.itemType
    )
  );

  const leftOf = (r) =>
    r.quantity - (r.claimedQuantity ?? 0);

  const fits = (r) => leftOf(r) >= p.quantity;

  const anyFits = matching.some(fits);

  const ordered = [...matching].sort(
    (a, b) => Number(fits(b)) - Number(fits(a))
  );

  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);

  async function claim() {
    setBusy(true);

    try {
      await claimPickup({
        pickupId: p.pickupId,
        volunteerName: name,
        requestId,
        ...(team ? { teamName: team } : {}),
      });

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
      <div className="font-semibold capitalize">
        {p.quantity} × {p.itemType}
      </div>

      <div className="text-sm muted">
        {p.collectionPoint} · {p.area}
      </div>

      <div className="mt-3">
        <ShelterPicker
          value={requestId}
          onChange={setRequestId}
          placeholder="Deliver to which shelter?"
          emptyText={`No shelter is asking for ${p.itemType}s right now.`}
          options={ordered.map((r) => {
            const u = urgency(r.neededBy);

            return {
              value: r.requestId,
              icon: u.icon,
              title: r.shelterName,
              sub: `${r.area} · ${
                r.claimedQuantity ?? 0
              }/${r.quantity} covered · ${u.label}`,
              disabled: !fits(r),
              note: fits(r)
                ? ""
                : `needs only ${leftOf(r)}, this bundle has ${p.quantity}`,
            };
          })}
        />
      </div>

      {matching.length > 0 && !anyFits && (
        <p className="text-xs text-yellow-200 mt-2">
          No open shelter needs as many as {p.quantity} {p.itemType}s right now.
          Bundles are given whole, so a shelter can post a bigger request,
          or the collection point can add a smaller bundle.
        </p>
      )}

      <button
        disabled={!requestId || busy}
        onClick={claim}
        className="btn mt-3"
      >
        {busy ? "Claiming…" : "Claim"}
      </button>
    </div>
  );
}

function MyPickupCard({ p, requests, name, team, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [target, setTarget] = useState("");

  const req = requests.find(
    (r) => r.requestId === p.requestId
  );

  const cancelled =
    p.status === "claimed" && req?.status === "cancelled";

  const changed =
    p.status === "claimed" &&
    req &&
    req.status !== "cancelled" &&
    req.version !== p.requestVersion;

  const isMine = sameName(p.claimedBy, name);

  const options = requests
    .filter(
      (r) =>
        r.status === "open" &&
        r.itemType === p.itemType &&
        r.requestId !== p.requestId &&
        r.quantity - (r.claimedQuantity ?? 0) >= p.quantity
    )
    .sort(
      (a, b) =>
        (b.area === p.area) - (a.area === p.area) ||
        new Date(a.neededBy) - new Date(b.neededBy)
    );

  async function deliver() {
    setBusy(true);

    try {
      await deliverPickup({
        pickupId: p.pickupId,
        volunteerName: name,
        ...(team ? { teamName: team } : {}),
      });

      toast.success(
        `You kept ${p.quantity} people warm tonight 🧣`,
        { duration: 5000 }
      );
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
      await reassignPickup({
        pickupId: p.pickupId,
        volunteerName: name,
        requestId: target,
        ...(team ? { teamName: team } : {}),
      });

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
        <div className="font-semibold capitalize">
          {p.quantity} × {p.itemType}
        </div>

        <span
          className={`text-xs px-2 py-1 rounded-full ${
            p.status === "delivered"
              ? "bg-green-400/25 text-green-200"
              : "bg-sky-400/25 text-sky-100"
          }`}
        >
          {p.status}
        </span>
      </div>

      <div className="text-sm muted">
        {p.collectionPoint} →{" "}
        {req ? `${req.shelterName}, ${req.area}` : "shelter"}
      </div>

      <div className="text-xs muted mt-0.5">
        {isMine
          ? "Claimed by you"
          : `Claimed by ${p.claimedBy} (teammate)`}
        {p.claimedAt ? ` · ${fmtWhen(p.claimedAt)}` : ""}
      </div>

      {p.status === "delivered" && (
        <div className="text-xs text-green-200 mt-0.5">
          Delivered by {p.deliveredBy ?? p.claimedBy} -{" "}
          {fmtWhen(p.deliveredAt)}
        </div>
      )}

      {req && <Progress r={req} />}

      {cancelled && !redirecting && (
        <button
          onClick={() => setRedirecting(true)}
          className="btn mt-3"
        >
          Redirect to another shelter
        </button>
      )}

      {cancelled && redirecting && (
        options.length === 0 ? (
          <div className="mt-3">
            <p className="muted text-sm">
              No other open shelter can take {p.quantity} {p.itemType}s right now.
            </p>

            <button
              onClick={() => setRedirecting(false)}
              className="btn btn-ghost mt-2"
            >
              Back
            </button>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <ShelterPicker
              value={target}
              onChange={setTarget}
              options={options.map((r) => {
                const left =
                  r.quantity - (r.claimedQuantity ?? 0);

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

            <div className="flex gap-2">
              <button
                disabled={!target || busy}
                onClick={redirect}
                className="btn"
              >
                {busy ? "Redirecting…" : "Confirm"}
              </button>

              <button
                onClick={() => setRedirecting(false)}
                className="btn btn-ghost !w-auto px-4"
              >
                Back
              </button>
            </div>
          </div>
        )
      )}

      {p.status === "claimed" && !cancelled && (
        <button
          disabled={busy}
          onClick={deliver}
          className="btn btn-green mt-3"
        >
          {busy ? "Saving…" : "Mark Delivered"}
        </button>
      )}
    </div>
  );
}

function RequestsTab({ requests }) {
  const [area, setArea] = useState("all");

  const open = sortRequests(
    requests.filter((r) => r.status === "open")
  );

  const areas = [...new Set(open.map((r) => r.area))];

  const shown =
    area === "all"
      ? open
      : open.filter((r) => r.area === area);

  return (
    <div>
      <select
        className="field mb-3"
        value={area}
        onChange={(e) => setArea(e.target.value)}
      >
        <option value="all">All areas</option>

        {areas.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>

      {shown.length === 0 ? (
        <p className="muted">
          No open requests right now.
        </p>
      ) : (
        shown.map((r) => {
          const u = urgency(r.neededBy);

          const maps =
            `https://www.google.com/maps/search/?api=1&query=${
              encodeURIComponent(`${r.shelterName}, ${r.area}`)
            }`;

          return (
            <div key={r.requestId} className="glass p-4 mb-3">
              <div className="flex justify-between items-center gap-2">
                <div className="font-semibold">
                  {r.shelterName}
                </div>

                <span className={`text-xs px-2 py-1 rounded-full ${u.cls}`}>
                  {u.icon} {u.label}
                </span>
              </div>

              <div className="text-sm muted capitalize">
                {r.quantity} {r.itemType}s · {r.area}
              </div>

              <Progress r={r} />

              <a
                href={maps}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost mt-3 block text-center"
              >
                📍 Directions
              </a>
            </div>
          );
        })
      )}
    </div>
  );
}

function TeamTab({ team, pickups }) {
  const members = useMemo(() => {
    const map = new Map();

    for (const p of pickups) {
      const k = normName(p.claimedBy);

      if (!k) continue;

      const entry = map.get(k) || {
        name: p.claimedBy,
        claimed: 0,
        deliveredItems: 0,
        onWayItems: 0,
      };

      entry.claimed += 1;

      const q = Number(p.quantity) || 0;

      if (p.status === "delivered") {
        entry.deliveredItems += q;
      } else {
        entry.onWayItems += q;
      }

      map.set(k, entry);
    }

    return [...map.values()];
  }, [pickups]);

  const totals = useMemo(
    () =>
      members.reduce(
        (acc, m) => ({
          claimed: acc.claimed + m.claimed,
          deliveredItems: acc.deliveredItems + m.deliveredItems,
          onWayItems: acc.onWayItems + m.onWayItems,
        }),
        {
          claimed: 0,
          deliveredItems: 0,
          onWayItems: 0,
        }
      ),
    [members]
  );

  return (
    <div className="space-y-3">
      <div className="glass p-4">
        <div className="font-semibold mb-1">
          Team {team}
        </div>

        <div className="text-xs muted">
          {members.length} member{members.length === 1 ? "" : "s"} ·{" "}
          {totals.claimed} bundles claimed ·{" "}
          {totals.deliveredItems} items delivered ·{" "}
          {totals.onWayItems} items on the way
        </div>
      </div>

      {members.length === 0 ? (
        <p className="muted">
          No team activity yet.
        </p>
      ) : (
        members.map((m) => (
          <div
            key={m.name}
            className="glass p-3 flex justify-between items-center text-sm"
          >
            <span className="font-medium">
              {m.name}
            </span>

            <span className="text-xs muted">
              {m.claimed} claimed ·{" "}
              {m.deliveredItems} delivered ·{" "}
              {m.onWayItems} on the way
            </span>
          </div>
        ))
      )}
    </div>
  );
}