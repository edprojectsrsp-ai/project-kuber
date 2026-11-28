import { Link } from "@tanstack/react-router";
import { AlertTriangle, CircleCheck, ClipboardList, OctagonAlert, PackageCheck } from "lucide-react";
import { useEffect, useState } from "react";

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(reducedMotion() ? value : 0);
  useEffect(() => {
    if (reducedMotion()) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 640);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown}</>;
}

const PIPELINE = [
  {
    key: "open",
    label: "Open",
    tab: "open",
    icon: ClipboardList,
    well: "bg-accent text-accent-foreground",
    bar: "bg-primary",
    match: (status: string) => status === "open" || status === "approved",
  },
  {
    key: "issued",
    label: "Awaiting receipt",
    tab: "issued",
    icon: PackageCheck,
    well: "bg-warn-soft text-warn",
    bar: "bg-warn",
    match: (status: string) => status === "issued",
  },
  {
    key: "closed",
    label: "Received",
    tab: "closed",
    icon: CircleCheck,
    well: "bg-ok-soft text-ok",
    bar: "bg-ok",
    match: (status: string) => status === "closed",
  },
] as const;

export function RequestPipeline({ slips }: { slips: { status: string }[] }) {
  const steps = PIPELINE.map((step) => ({ ...step, n: slips.filter((slip) => step.match(slip.status)).length }));
  const total = steps.reduce((sum, step) => sum + step.n, 0);
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Request flow</h2>
        <Link className="text-sm font-medium text-primary" to="/slips" search={{ tab: "all" }}>
          Open ledger
        </Link>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        {steps.map((step) =>
          step.n > 0 ? <div key={step.key} className={step.bar} style={{ width: `${(step.n / Math.max(total, 1)) * 100}%` }} /> : null,
        )}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {steps.map((step) => (
          <Link
            key={step.key}
            to="/slips"
            search={{ tab: step.tab }}
            className="rounded-xl border border-transparent px-2 py-2 transition hover:border-border hover:bg-muted"
          >
            <span className={`grid size-8 place-items-center rounded-lg ${step.well}`}>
              <step.icon className="size-4" />
            </span>
            <p className="mt-3 text-2xl font-semibold tabular-nums">
              <CountUp value={step.n} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{step.label}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function StockHealth({ items }: { items: { qty: number; availableQty?: number }[] }) {
  const qty = (item: { qty: number; availableQty?: number }) => item.availableQty ?? item.qty;
  const critical = items.filter((item) => qty(item) < 5).length;
  const low = items.filter((item) => {
    const available = qty(item);
    return available >= 5 && available < 10;
  }).length;
  const healthy = Math.max(0, items.length - critical - low);
  const total = Math.max(items.length, 1);
  const parts = [
    { label: "Healthy", n: healthy, filter: "healthy", icon: CircleCheck, well: "bg-ok-soft text-ok", bar: "bg-ok" },
    { label: "Low", n: low, filter: "low", icon: AlertTriangle, well: "bg-warn-soft text-warn", bar: "bg-warn" },
    { label: "Critical", n: critical, filter: "critical", icon: OctagonAlert, well: "bg-danger-soft text-danger", bar: "bg-danger" },
  ];
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Stock health</h2>
        <Link className="text-sm font-medium text-primary" to="/stock" search={{ filter: "low" }}>
          Review low stock
        </Link>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        {parts.map((part) =>
          part.n > 0 ? <div key={part.label} className={part.bar} style={{ width: `${(part.n / total) * 100}%` }} /> : null,
        )}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {parts.map((part) => (
          <Link key={part.label} to="/stock" search={{ filter: part.filter }} className="rounded-xl px-1 py-1 transition hover:bg-muted">
            <span className={`grid size-8 place-items-center rounded-lg ${part.well}`}>
              <part.icon className="size-4" />
            </span>
            <p className="mt-3 text-2xl font-semibold tabular-nums">
              <CountUp value={part.n} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{part.label}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
