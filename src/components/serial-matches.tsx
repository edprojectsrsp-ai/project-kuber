import { isUnavailable } from "@/lib/store/availability";
import { useRegister, personName } from "@/lib/store/use-register";
import type { Asset } from "@/lib/store/types";
import { Button } from "./ui/button";

export function SerialMatches({serial, assetId, onOpen}: {
  serial: string; assetId?: string; onOpen: (asset: Asset) => void;
}) {
  const assets = useRegister(s => s.assets);
  const people = useRegister(s => s.people);
  const value = serial.trim().toLowerCase();
  if (!value || isUnavailable(value)) return null;
  return assets.filter(row => row.id !== assetId && row.serialNo?.trim().toLowerCase() === value)
    .map(row => <div key={row.id} role="status" className="rounded-lg bg-muted p-3 text-sm sm:col-span-2">
      This serial number also appears on {row.assetNo} · {row.location || "Room not set"} · {personName(people,row.holderId)}.
      <Button type="button" size="sm" variant="link" onClick={() => onOpen(row)}>Open existing asset</Button>
    </div>);
}
