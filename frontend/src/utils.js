export function urgency(neededBy) {
  const ms = new Date(neededBy) - Date.now();
  if (ms <= 0) return { icon: "⚫", label: "overdue", cls: "bg-slate-400/25 text-slate-200" };
  const mins = Math.round(ms / 60000);
  const hrs = Math.round(ms / 3600000);
  if (ms < 24 * 3600000) {
    return {
      icon: "🔴",
      cls: "bg-red-400/25 text-red-100",
      label: mins < 60 ? `needed in ${mins} min` : `needed in ${hrs} hour${hrs === 1 ? "" : "s"}`,
    };
  }
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((day(new Date(neededBy)) - day(new Date())) / 864e5);
  if (days <= 1) return { icon: "🟡", label: "needed tomorrow", cls: "bg-yellow-300/25 text-yellow-100" };
  return { icon: "🟢", label: `needed in ${days} days`, cls: "bg-green-400/25 text-green-200" };
}

// open requests first, most urgent first
export function sortRequests(list) {
  const rank = (r) => (r.status === "open" ? 0 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b) || new Date(a.neededBy) - new Date(b.neededBy));
}

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// short, one-line label for dropdown options
export function optionLabel(r) {
  const u = urgency(r.neededBy);
  const left = r.quantity - (r.claimedQuantity ?? 0);
  return `${u.icon} ${clip(r.shelterName, 18)} · ${clip(r.area, 14)} · ${left} needed · ${u.label.replace("needed ", "")}`;
}