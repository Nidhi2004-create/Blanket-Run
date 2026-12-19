import { useRef } from "react";

export default function TiltCard({ children, className = "", max = 10 }) {
  const ref = useRef(null);

  function move(e) {
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(800px) rotateY(${x * max}deg) rotateX(${-y * max}deg) scale(1.02)`;
  }
  function leave() {
    ref.current.style.transform = "";
  }

  return (
    <div ref={ref} onMouseMove={move} onMouseLeave={leave}
      className={`transition-transform duration-150 ${className}`}>
      {children}
    </div>
  );
}