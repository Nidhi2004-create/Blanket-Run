import Snow from "../components/Snow";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { listPickups, listRequests } from "../api";

const roles = [
  { to: "/volunteer", label: "Volunteer", desc: "Claim a bundle and deliver it to a shelter" },
  { to: "/shelter", label: "Shelter", desc: "Post what your shelter needs this winter" },
  { to: "/collection-point", label: "Collection point", desc: "List donated blankets and jackets" },
];

const steps = [
  "Collection points list donated bundles",
  "Shelters post what they need",
  "One volunteer claims each bundle and delivers it",
];

export default function Home() {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    Promise.all([listPickups({ status: "all" }), listRequests({ status: "all" })])
      .then(([p, r]) => {
        const delivered = (p.pickups ?? []).filter((x) => x.status === "delivered");
        const sum = (t) => delivered.filter((x) => x.itemType === t).reduce((s, x) => s + x.quantity, 0);
        const names = Object.fromEntries((r.requests ?? []).map((x) => [x.requestId, x.shelterName]));
        const shelters = new Set(delivered.map((x) => names[x.requestId]).filter(Boolean));
        setStats({ blankets: sum("blanket"), jackets: sum("jacket"), shelters: shelters.size });
      })
      .catch(() => {});
  }, []);

  const show = (n) => (stats ? n : "–");

  return (
    <div className="relative min-h-screen overflow-hidden app-bg text-white">
      <Snow />
      <div className="relative z-10 max-w-md mx-auto p-6 pt-12 pb-16">
        <h1 className="title-3d text-5xl">Blanket Run</h1>
        <p className="muted mt-3 mb-8">
          Connecting donated blankets and jackets with the shelters that need them, through volunteers who deliver.
        </p>

        <div className="grid grid-cols-3 gap-3 mb-8">
          {[
            [show(stats?.blankets), "blankets delivered"],
            [show(stats?.jackets), "jackets delivered"],
            [show(stats?.shelters), "shelters helped"],
          ].map(([n, label]) => (
            <div key={label} className="glass p-3 text-center">
              <div className="text-3xl font-bold" style={{ fontFamily: "Fraunces, Georgia, serif" }}>{n}</div>
              <div className="text-xs muted mt-1">{label}</div>
            </div>
          ))}
        </div>

        <div className="space-y-3 mb-10">
          {roles.map((r) => (
            <Link key={r.to} to={r.to}
              className="glass flex items-center justify-between p-5 hover:border-sky-300 transition-colors">
              <span>
                <span className="block text-lg font-semibold">I'm a {r.label.toLowerCase()}</span>
                <span className="block text-sm muted">{r.desc}</span>
              </span>
              <span aria-hidden="true" className="text-xl muted">→</span>
            </Link>
          ))}
        </div>

        <h2 className="text-lg mb-3">How it works</h2>
        <ol className="space-y-2 text-sm muted">
          {steps.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="font-semibold text-white">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}