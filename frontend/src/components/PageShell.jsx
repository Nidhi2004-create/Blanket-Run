import Snow from "./Snow";
import { Link } from "react-router-dom";
export default function PageShell({ title, children }) {
  return (
    <div className="relative min-h-screen overflow-hidden app-bg text-white">
      <Snow />
      <div className="relative z-10 max-w-2xl mx-auto p-4 pb-16">
        <Link to="/" className="home-btn">← Home</Link>
        <h1 className="title-3d text-3xl mt-4 mb-5">{title}</h1>
        {children}
      </div>
    </div>
  );
}