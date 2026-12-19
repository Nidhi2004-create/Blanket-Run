import { Link } from "react-router-dom";
import Snow from "./Snow";

export default function PageShell({ title, children }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-slate-950 via-blue-950 to-sky-800 text-white">
      <Snow />
      <div className="relative z-10 max-w-2xl mx-auto p-4 pb-16">
        <Link to="/" className="home-btn">←  Home</Link>
        <h1 className="title-3d text-3xl font-extrabold mt-2 mb-4">{title}</h1>
        {children}
      </div>
    </div>
  );
}