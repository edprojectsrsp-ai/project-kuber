import { normalizeUnavailable } from "@/lib/store/availability";
import { ArrowLeftRight, DoorOpen, LayoutList, Pencil, Users } from "lucide-react";
import { ItemIcon } from "@/components/catalog-controls";
import { AssetStatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { personName } from "@/lib/store/use-register";
import type { Asset, AssetRequest, Person } from "@/lib/store/types";

export type AssetLayout = "workspace" | "list" | "people" | "rooms";

const LAYOUTS: { id: AssetLayout; label: string; icon: typeof LayoutList }[] = [
  { id: "workspace", label: "Allocation workspace", icon: Users },
  { id: "list", label: "Asset list", icon: LayoutList },
  { id: "rooms", label: "By room", icon: DoorOpen },
  { id: "people", label: "By employee", icon: Users },
];

export function AssetLayoutSwitch({
  value,
  onChange,
}: {
  value: AssetLayout;
  onChange: (value: AssetLayout) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Arrange assets">
      {LAYOUTS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={
            "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition " +
            (value === item.id
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-card text-muted-foreground hover:bg-muted")
          }
        >
          <item.icon className="size-4" />
          {item.label}
        </button>
      ))}
    </div>
  );
}

function samePlace(left?: string, right?: string) {
  return (left || "").trim().toLowerCase() === (right || "").trim().toLowerCase();
}

function roomLabel(location: string) {
  const trimmed = location.trim();
  return normalizeUnavailable(trimmed || "Room not set");
}

function compareRooms(left: string, right: string) {
  if (left === "Room not set") return 1;
  if (right === "Room not set") return -1;
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}

export function AssetBoards({
  layout,
  assets,
  people,
  requests,
  catalogRooms,
  broad,
  onOpen,
  onChangeAllocation,
  onEdit,
  onShowPerson,
  onShowRoom,
}: {
  layout: "people" | "rooms";
  assets: Asset[];
  people: Person[];
  requests: AssetRequest[];
  catalogRooms: string[];
  broad: boolean;
  onOpen: (asset: Asset) => void;
  onChangeAllocation: (asset: Asset) => void;
  onEdit: (asset: Asset) => void;
  onShowPerson: (personId: string) => void;
  onShowRoom: (room: string) => void;
}) {
  const pending = new Map<string, AssetRequest>();
  for (const request of requests) {
    if (request.status === "requested" || request.status === "pending-approval") pending.set(request.assetId, request);
  }
  const byId = new Map(people.map((person) => [person.id, person]));
  const held = new Set(assets.map((asset) => asset.holderId).filter((id): id is string => !!id));
  const idle = broad
    ? people.filter((person) => person.status === "active" && person.id !== "p_admin" && !held.has(person.id)).sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const usedRooms = new Set(assets.map((asset) => roomLabel(asset.location).toLowerCase()));
  const emptyRooms = broad
    ? catalogRooms.filter((room) => room.trim() && !usedRooms.has(room.trim().toLowerCase())).sort(compareRooms)
    : [];
  const groups = layout === "people" ? peopleGroups(assets, byId) : roomGroups(assets, byId);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {groups.map((group) => (
          <article key={group.key} className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold">{group.title}</h3>
                <p className="mt-0.5 text-sm text-muted-foreground">{group.meta}</p>
              </div>
              <div className="flex items-center gap-2">
                {group.room ? <span className="room-chip">{group.room}</span> : null}
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums">{group.assets.length}</span>
                {group.personId ? (
                  <button type="button" className="text-sm font-medium text-primary" onClick={() => onShowPerson(group.personId!)}>
                    Show in list
                  </button>
                ) : null}
                {group.roomFilter ? (
                  <button type="button" className="text-sm font-medium text-primary" onClick={() => onShowRoom(group.roomFilter!)}>
                    Show in list
                  </button>
                ) : null}
              </div>
            </header>
            <ul className="mt-4 grid gap-2 lg:grid-cols-2">
              {group.assets.map((asset) => {
                const person = asset.holderId ? byId.get(asset.holderId) : undefined;
                const move = pending.get(asset.id);
                const mismatch = !!person?.room && !!asset.location.trim() && !samePlace(person.room, asset.location);
                return (
                  <li key={asset.id} className="flex min-w-0 flex-col gap-1 rounded-xl bg-muted/50">
                    <button
                      type="button"
                      onClick={() => onOpen(asset)}
                      className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-muted"
                    >
                      <ItemIcon name={asset.kind} badge className="size-9" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-medium">{asset.assetNo}</span>
                          <AssetStatusBadge status={asset.status} />
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {asset.kind} · {asset.make} {asset.model}
                        </span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {layout === "people" ? roomLabel(asset.location) : asset.holderId ? personName(people, asset.holderId) : "Unassigned"}
                        </span>
                        {mismatch ? (
                          <span className="mt-1 block text-xs text-warn">
                            Holder’s room is {person?.room}
                          </span>
                        ) : null}
                        {move ? (
                          <span className="mt-1 block text-xs text-warn">
                            {move.requestType} pending → {move.toName}, room {move.room}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    <div className="mt-auto flex flex-wrap gap-1 px-2 pb-2">
                      <Button size="sm" variant="ghost" aria-label={`${asset.holderId ? "Change allocation for" : "Allocate"} ${asset.assetNo}`} onClick={() => onChangeAllocation(asset)}>
                        <ArrowLeftRight /> {asset.holderId ? "Change allocation" : "Allocate"}
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Edit ${asset.assetNo}`} onClick={() => onEdit(asset)}>
                        <Pencil /> Edit
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
      {layout === "people" && idle.length > 0 ? (
        <details className="rounded-xl border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Active people with no assets ({idle.length})</summary>
          <ul className="mt-3 flex flex-wrap gap-2">
            {idle.map((person) => (
              <li key={person.id}>
                <button type="button" className="rounded-full bg-muted px-2.5 py-1 text-xs" onClick={() => onShowPerson(person.id)}>
                  {person.name}
                  {person.room ? ` · ${person.room}` : ""}
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {layout === "rooms" && emptyRooms.length > 0 ? (
        <details className="rounded-xl border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Catalogue rooms with no assets ({emptyRooms.length})</summary>
          <ul className="mt-3 flex flex-wrap gap-2">
            {emptyRooms.map((room) => (
              <li key={room} className="rounded-full bg-muted px-2.5 py-1 text-xs">
                {room}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export function AssetOverview({ assets }: { assets: Asset[] }) {
  const assigned = assets.filter(asset => asset.holderId).length;
  const rooms = new Set(assets.map(asset => asset.location.trim().toLowerCase()).filter(Boolean));
  const counts = new Map<string, number>();
  for (const asset of assets) counts.set(asset.kind, (counts.get(asset.kind) ?? 0) + 1);
  const ranked = [...counts].sort(([first, a], [second, b]) => b - a || first.localeCompare(second));
  const shown = ranked.slice(0, 5);
  const remaining = ranked.slice(5).reduce((sum, [, count]) => sum + count, 0);
  if (remaining) shown.push(["Other types", remaining]);
  const colors = ["bg-primary", "bg-teal-500", "bg-sky-500", "bg-amber-500", "bg-violet-500", "bg-slate-500"];
  return (
    <section className="grid gap-4 rounded-xl border bg-card p-4 lg:grid-cols-[minmax(17rem,1fr)_1.5fr]" aria-label="Active asset overview">
      <dl className="grid grid-cols-3 gap-3">
        <Summary label="Assigned" value={assigned} />
        <Summary label="Unassigned" value={assets.length - assigned} />
        <Summary label="Locations" value={rooms.size} />
      </dl>
      <div className="space-y-2">
        <h2 className="text-sm font-medium">Active assets by type</h2>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          {shown.map(([kind, count], index) => <span key={kind} className={colors[index]} style={{ flexGrow: count, flexBasis: 0 }} />)}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {shown.map(([kind, count], index) => <li key={kind} className="flex items-center gap-1.5"><span className={`size-2 rounded-full ${colors[index]}`} aria-hidden="true" />{kind} <strong className="text-foreground">{count}</strong></li>)}
        </ul>
      </div>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-muted/50 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function peopleGroups(assets: Asset[], byId: Map<string, Person>) {
  const buckets = new Map<string, Asset[]>();
  for (const asset of assets) {
    const key = asset.holderId || "store";
    const list = buckets.get(key) ?? [];
    list.push(asset);
    buckets.set(key, list);
  }
  return [...buckets.entries()]
    .map(([key, list]) => {
      const person = key === "store" ? undefined : byId.get(key);
      list.sort((a, b) => a.assetNo.localeCompare(b.assetNo));
      return {
        key,
        title: key === "store" ? "Unassigned" : person?.name || "Unknown holder",
        meta: person
          ? [person.designation, person.section, person.personnelNo].filter(Boolean).join(" · ")
          : "Not allocated to a person",
        room: person?.room,
        personId: person ? person.id : undefined,
        roomFilter: undefined as string | undefined,
        assets: list,
      };
    })
    .sort((a, b) => {
      if (a.key === "store") return -1;
      if (b.key === "store") return 1;
      return a.title.localeCompare(b.title);
    });
}

function roomGroups(assets: Asset[], byId: Map<string, Person>) {
  const buckets = new Map<string, { label: string; assets: Asset[] }>();
  for (const asset of assets) {
    const label = roomLabel(asset.location);
    const bucket = buckets.get(label.toLowerCase()) ?? { label, assets: [] };
    bucket.assets.push(asset);
    buckets.set(label.toLowerCase(), bucket);
  }
  return [...buckets.values()]
    .map((bucket) => {
      bucket.assets.sort((a, b) => a.assetNo.localeCompare(b.assetNo));
      const names = [...new Set(bucket.assets.map((asset) => {
        const person = asset.holderId ? byId.get(asset.holderId) : undefined;
        return person?.name || (asset.holderId ? "Unknown holder" : "Unassigned");
      }))];
      return {
        key: bucket.label.toLowerCase(),
        title: bucket.label,
        meta: names.length ? names.join(", ") : "No holder recorded",
        room: undefined as string | undefined,
        personId: undefined as string | undefined,
        roomFilter: bucket.label,
        assets: bucket.assets,
      };
    })
    .sort((a, b) => compareRooms(a.title, b.title));
}
