import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { useRegister } from "@/lib/store/use-register";
import type { InventoryItem } from "@/lib/store/types";
import { formatDateTime } from "@/lib/format";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { QuantityControl } from "./catalog-controls";

export function StockHistory({
  item,
  onClose,
}: {
  item: InventoryItem | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={!!item}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-5xl overflow-auto">
        {item && <HistoryForm key={item.id} id={item.id} />}
      </DialogContent>
    </Dialog>
  );
}
function HistoryForm({ id }: { id: string }) {
  const user = useSession(s => s.user);
  const needsApproval = useRegister(s => s.settings.stockCorrectionApprovalRequired === true);
  const item = useRegister((s) => s.items.find((i) => i.id === id))!;
  const moves = useRegister((s) => s.moves).filter((m) => m.itemId === id);
  const slips = useRegister(s => s.slips);
  const people = useRegister(s => s.people);
  let balance = item.qty;
  const rows = moves.filter(m => !m.correctionOf).map(m => { const qty = moves.find(x => x.correctionOf === m.id)?.correctionTo ?? m.qty; const after = balance; balance += m.type === "in" ? -qty : qty; const slip = slips.find(s => s.id === m.slipId); const person = people.find(p => p.id === slip?.personId); return { ...m, qty, after, slip, person }; });
  const [count, setCount] = useState(item.qty),
    [note, setNote] = useState(""),
    [adjusting, setAdjusting] = useState(false),
    [busy, setBusy] = useState(false),
    [correcting, setCorrecting] = useState<string | null>(null),
    [correctedQty, setCorrectedQty] = useState(0),
    [correctionReason, setCorrectionReason] = useState(""),
    [correctedReference, setCorrectedReference] = useState("");
  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>{item.name} · stock history</DialogTitle>
        <DialogDescription>
          {item.make} · {item.stockNo ? `Stock no. ${item.stockNo} · ` : ""}{item.qty} {item.unit} on shelf
        </DialogDescription>
      </DialogHeader>
      {user?.role !== "owner" && !item.inactive && <Button variant="outline" onClick={() => setAdjusting((v) => !v)}>
        Record physical count
      </Button>}
      {adjusting && (
        <form
          className="space-y-3 rounded-xl bg-muted p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const result = await useRegister.getState().adjustStock(id, count, note);
              setNote("");
              setAdjusting(false);
              toast.success(
                result.pending ? "Reduction submitted for administrator approval" : "Physical count recorded",
              );
            } catch (error) { toast.error((error as Error).message); } finally {
              setBusy(false);
            }
          }}
        >
          <QuantityControl
            label="Physical count"
            min={0}
            value={count}
            onChange={setCount}
          />
          <Input
            required
            aria-label="Adjustment reason"
            placeholder="Reason for stock adjustment"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">{needsApproval ? 'A lower count must be submitted by the storekeeper and approved by an administrator.' : 'Only the storekeeper can record a lower count; approval is currently off.'}</p><Button disabled={busy || !note.trim()}>Save count</Button>
        </form>
      )}
      {correcting && <form className="space-y-3 rounded-xl border bg-muted/40 p-4" onSubmit={async e=>{e.preventDefault();setBusy(true);try{const result=await useRegister.getState().correctStockReceipt(correcting,correctedQty,correctionReason,correctedReference);toast.success(result.pending ? "Correction submitted for administrator approval" : "Receipt updated");setCorrecting(null);setCorrectionReason("");}catch(error){toast.error((error as Error).message)}finally{setBusy(false)}}}>
        <p className="text-sm font-medium">Edit receipt details</p><Input aria-label="Receipt details or reference" value={correctedReference} onChange={e=>setCorrectedReference(e.target.value)} placeholder="Receipt details or reference"/><QuantityControl label="Correct quantity received" min={0} value={correctedQty} onChange={setCorrectedQty}/><Input required aria-label="Receipt correction reason" value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)} placeholder="Reason for correction"/><p className="text-xs text-muted-foreground">{needsApproval ? "Reductions require administrator approval." : "The stock balance will update when you save."}</p><div className="flex gap-2"><Button disabled={busy || !correctionReason.trim()}>Save changes</Button><Button type="button" variant="outline" onClick={()=>setCorrecting(null)}>Cancel</Button></div>
      </form>}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[750px] text-left text-sm">
          <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr><th className="p-3">Date</th><th className="p-3">Details / reference</th><th className="p-3">Issued to</th><th className="p-3">Recorded by</th><th className="p-3 text-right">Received</th><th className="p-3 text-right">Issued / reduced</th><th className="p-3 text-right">Balance</th><th className="p-3">Action</th></tr></thead>
          <tbody className="divide-y">{rows.map(m => <tr key={m.id}><td className="p-3 whitespace-nowrap">{formatDateTime(m.at)}</td><td className="p-3">{m.reference ?? m.note ?? "Stock movement"}{m.slip && <div className="text-xs text-muted-foreground">{m.slip.number}</div>}</td><td className="p-3">{m.person ? `${m.person.name} · ${m.person.personnelNo}` : m.slipId ? "Employee unavailable" : "—"}</td><td className="p-3">{m.by || "—"}</td><td className="p-3 text-right tabular-nums text-emerald-700">{m.type === "in" ? m.qty : "—"}</td><td className="p-3 text-right tabular-nums text-orange-700">{m.type === "out" ? m.qty : "—"}</td><td className="p-3 text-right tabular-nums font-medium">{m.after}</td><td className="p-3">{["store","owner","admin"].includes(user?.role || "") && !item.inactive && m.type === "in" && !m.slipId && !m.correctionOf && !m.note?.startsWith("Physical count adjustment:") && <Button size="sm" variant="outline" onClick={()=>{setCorrecting(m.id);setCorrectedQty(moves.find(x=>x.correctionOf===m.id)?.correctionTo ?? m.qty);setCorrectedReference(m.reference ?? m.note ?? "");setCorrectionReason("")}}>Edit</Button>}</td></tr>)}</tbody>
        </table>
        {!moves.length && <p className="p-4 text-sm text-muted-foreground">No stock movements yet.</p>}
      </div>
      <p className="text-xs text-muted-foreground">Register for {item.name} · {item.make || "Generic"} · unit: {item.unit}. Most recent entries first.</p>
    </div>
  );
}
