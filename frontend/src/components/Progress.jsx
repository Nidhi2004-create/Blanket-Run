export default function Progress({ r }) {
  const done = r.claimedQuantity ?? 0;
  const pct = Math.min(100, Math.round((done / r.quantity) * 100));
  const full = done >= r.quantity;
  return (
    <div className="mt-2">
      <div className="flex justify-between text-xs muted">
        <span><strong className="text-white">{done}/{r.quantity}</strong> covered</span>
        <span>{full ? "✅ fully covered" : done > 0 ? `🤝 Team up: ${r.quantity - done} still needed` : `${r.quantity} still needed`}</span>
      </div>
      <div className="h-2 rounded-full bg-white/15 overflow-hidden mt-1">
        <div className="h-full bg-gradient-to-r from-sky-400 to-green-400" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}