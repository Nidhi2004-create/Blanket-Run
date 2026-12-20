import { useState, useEffect, useRef } from "react";

export default function ShelterPicker({ options, value, onChange, placeholder = "Choose a shelter", emptyText = "No shelters available right now." }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const empty = options.length === 0;

  useEffect(() => {
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
    };
  }, []);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)}
        aria-haspopup="listbox" aria-expanded={open}
        className="field flex items-center justify-between gap-2 text-left">
        <span className="truncate min-w-0">
          {selected ? `${selected.icon} ${selected.title}` : empty ? "No open requests for this item" : placeholder}
        </span>
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        <ul role="listbox" style={{ colorScheme: "dark" }}
          className="absolute z-30 left-0 right-0 mt-1 max-h-64 overflow-y-auto overflow-x-hidden rounded-xl border border-[#33507a] bg-[#0d1b33] shadow-lg">
          {empty ? (
            <li className="px-3 py-3 text-sm muted">{emptyText}</li>
          ) : (
            options.map((o) => (
              <li key={o.value} role="option" aria-selected={o.value === value} aria-disabled={o.disabled}>
                <button type="button" disabled={o.disabled}
                  onClick={() => { onChange(o.value); setOpen(false); }}
                  className={`w-full text-left px-3 py-2 break-words ${o.disabled ? "opacity-40 cursor-not-allowed" : "hover:bg-white/10"} ${o.value === value ? "bg-white/15" : ""}`}>
                  <span className="block text-sm font-medium">{o.icon} {o.title}</span>
                  <span className="block text-xs muted">{o.sub}{o.note ? ` · ${o.note}` : ""}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
