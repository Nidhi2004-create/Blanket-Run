import { useState } from "react";
import { Link } from "react-router-dom";
import Snow from "../components/Snow";
import TiltCard from "../components/TiltCard";

const buttons = [
  { to: "/volunteer", icon: "🧣", label: "I'm a Volunteer", desc: "Claim a bundle and deliver warmth" },
  { to: "/shelter", icon: "🏠", label: "I'm a Shelter", desc: "Tell us what you need this winter" },
  { to: "/collection-point", icon: "🎁", label: "I'm a Collection Point", desc: "List donated blankets and jackets" },
];

const floaters = [
  { e: "🧣", pos: { left: "4%", top: "6%" }, z: 90, delay: "0s" },
  { e: "🎄", pos: { right: "6%", top: "0%" }, z: 40, delay: "0.8s" },
  { e: "⛄", pos: { left: "12%", bottom: "0%" }, z: 120, delay: "1.4s" },
  { e: "🧤", pos: { right: "10%", bottom: "4%" }, z: 70, delay: "0.4s" },
];

export default function Home() {
  const [rot, setRot] = useState({ x: 0, y: 0 });

  function onMove(e) {
    setRot({ x: e.clientX / window.innerWidth - 0.5, y: e.clientY / window.innerHeight - 0.5 });
  }

  return (
    <div onMouseMove={onMove}
      className="relative min-h-screen overflow-hidden bg-gradient-to-b from-slate-950 via-blue-950 to-sky-800 text-white">
      <Snow />
      <div className="relative z-10 max-w-md mx-auto p-6 pt-10">
        <div style={{ perspective: "900px" }}>
          <div className="relative h-52 flex items-center justify-center"
            style={{
              transformStyle: "preserve-3d",
              transform: `rotateY(${rot.x * 14}deg) rotateX(${-rot.y * 14}deg)`,
              transition: "transform 0.1s",
            }}>
            {floaters.map((f) => (
              <div key={f.e} className="absolute text-4xl"
                style={{ ...f.pos, transform: `translateZ(${f.z}px)` }}>
                <span className="floaty inline-block" style={{ animationDelay: f.delay }}>{f.e}</span>
              </div>
            ))}
            <h1 className="title-3d text-5xl font-extrabold text-center"
              style={{ transform: "translateZ(60px)" }}>
              Blanket Run
            </h1>
          </div>
        </div>

        <p className="text-center text-sky-100 mb-8">
          Getting winter warmth to the people who need it most.
        </p>

        <div className="space-y-4">
          {buttons.map((b) => (
            <TiltCard key={b.to}>
              <Link to={b.to}
                className="flex items-center gap-4 rounded-2xl bg-white/10 backdrop-blur-md border border-white/25 p-5 shadow-xl hover:bg-white/20">
                <span className="text-4xl">{b.icon}</span>
                <span>
                  <span className="block text-lg font-semibold">{b.label}</span>
                  <span className="block text-sm text-sky-100">{b.desc}</span>
                </span>
              </Link>
            </TiltCard>
          ))}
        </div>
      </div>
    </div>
  );
}