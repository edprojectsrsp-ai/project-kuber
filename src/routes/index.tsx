import { isActiveAsset } from '@/lib/store/asset-status';
import { AssetRequests } from '@/components/asset-requests';
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Archive,
  ClipboardList,
  Package,
  PackageCheck,
  MonitorSmartphone,
  ArrowUpRight,
  Plus,
} from "lucide-react";
import { useSession } from "@/lib/session";
import { useRegister, personLabel } from "@/lib/store/use-register";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { SlipStatusBadge } from "@/components/status-badge";
import { StockNotifications } from "@/components/stock-notifications";
import { MyAssets } from "@/components/employee-home";
import { ItemIcon } from "@/components/catalog-controls";
import { CountUp, RequestPipeline, StockHealth } from "@/components/dashboard-widgets";
import { formatDate } from "@/lib/format";
export const Route = createFileRoute("/")({ component: Dashboard });
function Dashboard() {
  const user = useSession((s) => s.user)!;
  const { slips, items, assets, people, settings, archivedItems } = useRegister();
  const historyItems = [...items, ...(archivedItems || [])];
  const staff = (user.role !== 'employee' && user.role !== 'owner');
  const open = slips.filter((s) =>
      ["open", "approved"].includes(s.status),
    ).length,
    awaiting = slips.filter((s) => s.status === "issued").length,
    low = items.filter((i) => !i.inactive && (i.availableQty ?? i.qty) < 10),
    unallocated = assets.filter(
      (a) => !a.holderId && isActiveAsset(a),
    ).length;
  const recent = [...slips]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);
  const cards = [
    {
      label: "Open requests",
      value: open,
      hint: "Waiting for issue",
      icon: ClipboardList,
      well: "bg-accent text-accent-foreground",
      to: "/slips",
      search: { tab: "open" },
    },
    {
      label: "Awaiting receipt",
      value: awaiting,
      hint: staff ? "Issued · user to confirm" : "Please confirm your material",
      icon: PackageCheck,
      well: "bg-warn-soft text-warn",
      to: "/slips",
      search: { tab: "issued" },
    },
    ...(staff
      ? [
          {
            label: "Low stock items",
            value: low.length,
            hint: "Below 10 available",
            icon: Archive,
            well: "bg-danger-soft text-danger",
            to: "/stock",
            search: { filter: "low" },
          },
          {
            label: "Assets in store",
            value: unallocated,
            hint: "Unallocated assets",
            icon: MonitorSmartphone,
            well: "bg-ok-soft text-ok",
            to: "/assets",
            search: { view: "store" },
          },
        ]
      : [
          {
            label: "Received",
            value: slips.filter((s) => s.status === "closed").length,
            hint: "Completed requests",
            icon: Archive,
            well: "bg-ok-soft text-ok",
            to: "/slips",
            search: { tab: "closed" },
          },
          {
            label: "My assets",
            value: assets.filter((asset) => asset.holderId === user.personId).length,
            hint: "Allocated to you",
            icon: MonitorSmartphone,
            well: "bg-accent text-accent-foreground",
            to: "/assets",
            search: {},
          },
        ]),
  ];
  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <PageHeader
        eyebrow={settings.officeName}
        title={
          staff
            ? "Your store, at a glance"
            : "Hello, " + user.name.split(" ")[0]
        }
        description={
          staff
            ? "Material, people and assets — one clear view of your store."
            : "Track your requests, confirm material received, and see your assets."
        }
        actions={
          <Button asChild>
            <Link to={staff ? "/stock" : "/slips"}>
              {staff ? <Package /> : <Plus />}
              {staff ? "Open inventory" : "Request material"}
            </Link>
          </Button>
        }
      />
      {staff && <StockNotifications banner />}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c, index) => (
          <Link
            key={c.label}
            to={c.to}
            search={c.search}
            className="dash-stat group rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-1 hover:border-primary/30 hover:shadow-md"
            style={{ animationDelay: `${index * 70}ms` }}
          >
            <div className="flex items-start justify-between">
              <span className={`grid size-10 place-items-center rounded-xl ${c.well}`}>
                <c.icon className="size-5" />
              </span>
              <ArrowUpRight className="size-4 text-muted-foreground opacity-40 transition group-hover:opacity-100" />
            </div>
            <p className="mt-5 text-sm text-muted-foreground">{c.label}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">
              <CountUp value={c.value} />
            </p>
            <p className="mt-2 text-xs text-muted-foreground">{c.hint}</p>
          </Link>
        ))}
      </section>
      {!staff && awaiting > 0 && (
        <Link
          to="/slips"
          search={{ tab: "issued" }}
          className="receipt-pulse block rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-800"
        >
          {awaiting} {awaiting === 1 ? "request is" : "requests are"} awaiting
          your receipt confirmation. Tap to review.
        </Link>
      )}
      <div className={staff ? "grid gap-3 lg:grid-cols-2" : ""}>
        <RequestPipeline slips={slips} />
        {staff ? <StockHealth items={items.filter(i => !i.inactive)} /> : null}
      </div>
      <section className="rounded-2xl border bg-card p-5 sm:p-6">
        <div className="mb-5 flex justify-between gap-3">
          <h2 className="text-lg font-semibold">Recent requests</h2>
          <Link
            className="text-sm text-primary"
            to="/slips"
            search={{ tab: "all" }}
          >
            View all
          </Link>
        </div>
        <div className="space-y-2">
          {recent.map((s) => (
            <Link
              key={s.id}
              to="/slips/$slipId"
              params={{ slipId: s.id }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-3 transition hover:bg-muted"
            >
              <div>
                <p className="text-sm font-semibold">
                  {s.number}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {personLabel(people, s.personId)}
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{formatDate(s.createdAt)}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {s.lines.slice(0, 3).map((line) => {
                    const item = historyItems.find((entry) => entry.id === line.itemId);
                    return (
                      <span key={line.itemId} className="inline-flex items-center gap-1.5 rounded-full bg-muted py-1 pr-2 pl-1 text-xs">
                        <ItemIcon name={item?.name} icon={item?.icon} badge className="size-6" />
                        {item?.name || "Item"}
                      </span>
                    );
                  })}
                  {s.lines.length > 3 ? (
                    <span className="self-center text-xs text-muted-foreground">+{s.lines.length - 3}</span>
                  ) : null}
                </div>
              </div>
              <SlipStatusBadge status={s.status} />
            </Link>
          ))}
          {!recent.length && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Your requests will appear here.
            </p>
          )}
        </div>
      </section>
      {staff ? (
        <section className="rounded-2xl border bg-card p-5 sm:p-6">
          <div className="mb-4 flex justify-between">
            <h2 className="font-semibold">Stock to watch</h2>
            <Link
              className="text-sm text-primary"
              to="/stock"
              search={{ filter: "low" }}
            >
              View low stock
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {low.slice(0, 6).map((i) => (
              <Link
                to="/stock"
                search={{ filter: "low" }}
                key={i.id}
                className="flex items-center gap-3 rounded-xl bg-muted/50 p-3"
              >
                <span className="rounded-xl bg-card p-3 text-primary">
                  <ItemIcon name={i.name} icon={i.icon} badge className="size-9" />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-medium">{i.name}</p>
                  <p className="text-xs text-muted-foreground">{i.make}</p>
                </div>
                <span
                  className={
                    "rounded-full px-2.5 py-1 text-xs font-semibold " +
                    ((i.availableQty ?? i.qty) < 5 ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn")
                  }
                >
                  {i.availableQty ?? i.qty} {i.unit}
                </span>
              </Link>
            ))}
          </div>
          {!low.length && (
            <p className="text-sm text-muted-foreground">
              All items have at least 10 available.
            </p>
          )}
        </section>
      ) : (
        <><MyAssets compact /><AssetRequests/></>
      )}
    </div>
  );
}
