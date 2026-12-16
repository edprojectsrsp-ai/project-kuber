import { Badge } from "@/components/ui/badge";
import type { AssetRequest, AssetStatus, SlipStatus } from "@/lib/store/types";

export function SlipStatusBadge({ status }: { status: SlipStatus }) {
  const label =
    status === "open"
      ? "Open"
      : status === "approved" ? "Open" : status === "issued"
        ? "Awaiting receipt"
        : status === "closed"
          ? "Received"
          : "Cancelled";
  return <Badge className={status === "issued" ? "receipt-pulse" : undefined} variant={status === "approved" ? "open" : status}>{label}</Badge>;
}

const ASSET_REQUEST_BADGE: Record<AssetRequest["status"], { label: string; variant: "open" | "issued" | "closed" | "danger" | "cancelled" }> = {
  saved: { label: "Saved", variant: "closed" },
  requested: { label: "Requested", variant: "open" },
  "pending-approval": { label: "Awaiting approval", variant: "issued" },
  approved: { label: "Approved", variant: "closed" },
  rejected: { label: "Rejected", variant: "danger" },
  cancelled: { label: "Cancelled", variant: "cancelled" },
};

export function AssetRequestBadge({ status }: { status: AssetRequest["status"] }) {
  const item = ASSET_REQUEST_BADGE[status];
  return <Badge variant={item.variant}>{item.label}</Badge>;
}

export function AssetStatusBadge({ status }: { status: AssetStatus }) {
  if (status === "unallocated") return <Badge variant="open">Unallocated · verify</Badge>;
  if (status === "in-store") return <Badge variant="store">In store</Badge>;
  if (status === "condemned") return <Badge variant="danger">Condemned</Badge>;
  if (status === "deactivated") return <Badge variant="outline">Deactivated</Badge>;
  return <Badge variant="closed">In use</Badge>;
}
