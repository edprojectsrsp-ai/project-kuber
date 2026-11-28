import { useSession } from '@/lib/session';
import { useState } from "react";
import { useRegister } from "@/lib/store/use-register";
import { PageHeader } from "./page-header";
import { SearchField } from "./search-field";
import { Card, CardContent } from "./ui/card";
import { AssetStatusBadge } from "./status-badge";
import { ItemIcon } from "./catalog-controls";
export function MyAssets({ compact = false }: { compact?: boolean }) {
  const assets = useRegister((s) => s.assets);
  const user = useSession(s=>s.user)!;
  const [q, setQ] = useState("");
  const filtered = assets.filter(a=>a.holderId===user.personId).filter((a) =>
    [a.kind, a.assetNo, a.asr, a.make, a.model, a.location, a.serialNo, a.acType, a.capacity, a.material, a.notes]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const byRoom = new Map<string, typeof filtered>();
  for (const asset of filtered) {
    const room = asset.location.trim() || "Room not set";
    const list = byRoom.get(room) ?? [];
    list.push(asset);
    byRoom.set(room, list);
  }
  const rooms = [...byRoom.entries()].sort((a, b) => {
    if (a[0] === "Room not set") return 1;
    if (b[0] === "Room not set") return -1;
    return a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" });
  });
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {!compact && (
        <PageHeader
          eyebrow="My register"
          title="My assets"
          description="Your allocated assets and rooms. Use Contact store / Request asset change below for transfers, replacements or room changes."
        />
      )}
      {compact && <h2 className="text-lg font-semibold">My assets</h2>}
      {!compact && (
        <SearchField
          value={q}
          onChange={setQ}
          placeholder="Search ASR, ID, description, make, room or specifications…"
        />
      )}
      <div className="space-y-5">
        {rooms.map(([room, roomAssets]) => (
          <section key={room} className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <span className="room-chip">{room}</span>
              <span className="text-muted-foreground">{roomAssets.length}</span>
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {roomAssets.map((a) => (
                <Card key={a.id}>
                  <CardContent className="space-y-2 p-5">
                    <div className="mb-3 flex items-center gap-3">
                      <ItemIcon name={a.kind} badge className="size-12" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{a.kind}</p>
                        <p className="truncate text-xs text-muted-foreground">{a.make} {a.model}</p>
                      </div>
                      <AssetStatusBadge status={a.status} />
                    </div>
                    <p className="item-description text-lg font-semibold">{a.assetNo}</p>
                    <p className="text-sm text-muted-foreground">ASR {a.asr || "—"}</p>
                    {a.acType && <p className="text-sm">{a.acType} · {a.capacity} tonnes</p>}
                    {a.material && <p className="text-sm">Material {a.material}</p>}
                    {a.notes && <p className="text-sm text-muted-foreground">{a.notes}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>
      {!filtered.length && (
        <p className="text-sm text-muted-foreground">
          {q
            ? "No assets match your search."
            : "No assets are currently allocated to you."}
        </p>
      )}
    </div>
  );
}
