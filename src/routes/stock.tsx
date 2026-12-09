import { CustomFields, CustomFieldSummary, useBuiltinVisibility } from '@/components/form-builder';
import { StockHistory } from "@/components/stock-history";
import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowUpDown, FolderTree, History, Info, LayoutGrid, List, PackagePlus, PackageSearch, Pencil, Plus, Power, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { useRegister } from "@/lib/store/use-register";
import type { InventoryItem, StockCorrection } from "@/lib/store/types";
import { PageHeader } from "@/components/page-header";
import { SearchField } from "@/components/search-field";
import {
  CatalogSelect,
  ItemNameInput,
  ItemIcon,
  ITEM_ICONS,
  ICON_STYLES,
  QuantityControl,
} from "@/components/catalog-controls";
import { RequestDialog } from "@/components/request-dialog";
import { Field } from "@/components/form-field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/empty-state";
export const Route = createFileRoute("/stock")({
  validateSearch: (s: Record<string, unknown>): { filter?: string } => ({
    filter: ["low", "critical", "out", "healthy"].includes(String(s.filter))
      ? String(s.filter)
      : undefined,
  }),
  component: StockPage,
});
type StockLevel = "out" | "critical" | "low" | "healthy";
export function stockLevel(n: number): StockLevel {
  return n <= 0 ? "out" : n < 5 ? "critical" : n < 10 ? "low" : "healthy";
}
const LEVELS: Record<StockLevel, { label: string; pill: string; bar: string; dot: string }> = {
  out: { label: "Out of stock", pill: "border-red-600 bg-red-600 text-white", bar: "bg-red-500", dot: "bg-red-600" },
  critical: { label: "Very low", pill: "border-red-200 bg-red-50 text-red-700", bar: "bg-red-500", dot: "bg-red-400" },
  low: { label: "Low stock", pill: "border-orange-200 bg-orange-50 text-orange-700", bar: "bg-orange-400", dot: "bg-orange-400" },
  healthy: { label: "Healthy", pill: "border-emerald-200 bg-emerald-50 text-emerald-700", bar: "bg-emerald-500", dot: "bg-emerald-500" },
};
const INVENTORY_VIEWS = {
  grid: { label: "Card view", icon: LayoutGrid },
  list: { label: "List view", icon: List },
  category: { label: "Category view", icon: FolderTree },
} as const;
type InventoryView = keyof typeof INVENTORY_VIEWS;

const FILTERS = [
  ["all", "All", ""],
  ["low", "Needs restock", "bg-orange-400"],
  ["critical", "Very low", "bg-red-400"],
  ["out", "Out of stock", "bg-red-600"],
  ["healthy", "Healthy", "bg-emerald-500"],
] as const;
// Stable fallback: a fresh [] inside a store selector re-renders forever (React error #185).
const NO_CORRECTIONS: StockCorrection[] = [];
const SORTS = { name: "Name A–Z", lowest: "Lowest stock first", highest: "Highest stock first" } as const;
type SortKey = keyof typeof SORTS;
const available = (i: InventoryItem) => i.availableQty ?? i.qty;
function inFilter(n: number, filter?: string) {
  if (filter === "low") return n < 10;
  if (filter === "critical") return n < 5;
  if (filter === "out") return n <= 0;
  if (filter === "healthy") return n >= 10;
  return true;
}

function StockPill({ n }: { n: number }) {
  const level = LEVELS[stockLevel(n)];
  return <span className={"inline-flex shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium " + level.pill}>{level.label}</span>;
}

// Scaled to 20 so the 5 and 10 thresholds sit at a quarter and a half; anything above 20 reads as full.
function StockMeter({ n, className = "" }: { n: number; className?: string }) {
  const pct = Math.max(n > 0 ? 4 : 0, Math.min(100, (n / 20) * 100));
  return (
    <div className={"stock-meter " + className} aria-hidden="true">
      <span className={LEVELS[stockLevel(n)].bar} style={{ width: pct + "%" }} />
    </div>
  );
}

function StockPage() {
  const user = useSession((s) => s.user)!;
  const owner = user.role === 'owner';
  const staff = (user.role !== 'employee' && user.role !== 'owner');
  const items = useRegister((s) => s.items);
  const configuredCategories = useRegister((s) => s.catalogs?.categories);
  const corrections = useRegister(s => s.stockCorrections ?? NO_CORRECTIONS);
  const reviewCorrection = useRegister(s => s.reviewStockCorrection);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const { filter } = Route.useSearch();
  const navigate = useNavigate();
  const [q, setQ] = useState(""),
    [view, setView] = useState<InventoryView>(() => {
      const saved = localStorage.getItem("kuber-inventory-view");
      return saved === "list" || saved === "category" ? saved : "grid";
    }),
    [sort, setSort] = useState<SortKey>(() => {
      const saved = localStorage.getItem("kuber-inventory-sort");
      return saved && saved in SORTS ? (saved as SortKey) : "name";
    }),
    [editing, setEditing] = useState<InventoryItem | "new" | null>(null),
    [receiving, setReceiving] = useState<InventoryItem | null>(null),
    [request, setRequest] = useState(false),
    [history, setHistory] = useState<InventoryItem | null>(null),
    [showInactive, setShowInactive] = useState(false),
    [changing, setChanging] = useState<string | null>(null);
  const query = q.trim().toLowerCase();
  const searched = items.filter((i) =>
    (staff ? !!i.inactive === showInactive : !i.inactive) && [i.name, i.stockNo, i.make, i.category, i.unit, i.qty, available(i)].join(" ").toLowerCase().includes(query),
  );
  const filtered = searched
    .filter((i) => inFilter(available(i), filter))
    .sort((a, b) =>
      sort === "lowest"
        ? available(a) - available(b) || a.name.localeCompare(b.name)
        : sort === "highest"
          ? available(b) - available(a) || a.name.localeCompare(b.name)
          : a.name.localeCompare(b.name),
    );
  const categories = new Map<string, { label: string; items: InventoryItem[] }>();
  if (view === "category") {
    for (const category of configuredCategories ?? []) {
      const label = category.trim();
      if (label && !categories.has(label.toLowerCase())) {
        categories.set(label.toLowerCase(), { label, items: [] });
      }
    }
    for (const item of filtered) {
      const label = item.category?.trim() || "Uncategorized";
      const key = label.toLowerCase();
      const group = categories.get(key);
      if (group) group.items.push(item);
      else categories.set(key, { label, items: [item] });
    }
  }
  const groups = view === "category"
    ? [...categories].sort(([, a], [, b]) => a.label.localeCompare(b.label))
    : [["all", { label: "", items: filtered }]] as const;

  const setFilter = (key: string) =>
    void navigate({ to: "/stock", search: { filter: key === "all" ? undefined : key } });
  const clear = () => {
    setQ("");
    setFilter("all");
  };
  const actions = (i: InventoryItem, compact: boolean) =>
    (staff || owner) && (
      <>
        {staff && !i.inactive && <Button
          size="sm"
          variant="outline"
          aria-label={compact ? "Receive stock for " + i.name : undefined}
          title={compact ? "Receive stock" : undefined}
          className={compact ? "whitespace-nowrap" : undefined}
          onClick={() => setReceiving(i)}
        >
          <PackagePlus className="size-4" />
          {compact ? "Add stock" : "Receive stock"}
        </Button>}
        <Button size="sm" variant="ghost" title="Stock history" aria-label={"Stock history for " + i.name} className="size-9 p-0" onClick={() => setHistory(i)}>
          <History className="size-4" />
        </Button>
        {staff && !i.inactive && <Button size="sm" variant="ghost" title="Edit item" aria-label={"Edit " + i.name} className="size-9 p-0" onClick={() => setEditing(i)}>
          <Pencil className="size-4" />
        </Button>}
        {staff && <Button size="sm" variant="ghost" disabled={!!changing || (!i.inactive && i.qty !== 0)} title={i.inactive ? "Reactivate item" : i.qty !== 0 ? "Only zero-stock items can be deactivated" : "Deactivate item"} aria-label={(i.inactive ? "Reactivate " : "Deactivate ") + i.name} onClick={async()=>{setChanging(i.id);try{if(i.inactive)await useRegister.getState().reactivateItem(i.id);else await useRegister.getState().deactivateItem(i.id);toast.success(i.inactive ? "Item reactivated" : "Item deactivated");}catch(e){toast.error((e as Error).message)}finally{setChanging(null)}}}>{i.inactive ? <RotateCcw className="size-4"/> : <Power className="size-4"/>}</Button>}
      </>
    );
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {items.some((item) => item.sampleBalance) && (
        <p role="status" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-sm text-amber-950">
          <Info className="mt-0.5 size-4 shrink-0 text-amber-700" />
          Sample opening balances are present for setup. Record verified quantities using physical count adjustment.
        </p>
      )}
      <PageHeader
        eyebrow="Material catalogue"
        title="Inventory"
        description="Quantities show what is available after open requests. Stock updates when material is issued."
        actions={
          staff ? (
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              New item
            </Button>
          ) : (
            <Button onClick={() => setRequest(true)}>Request material</Button>
          )
        }
      />
      {staff && corrections.some(r=>r.status==='pending') && <section className="rounded-2xl border bg-card p-4 space-y-3"><h2 className="font-semibold">Stock corrections awaiting approval</h2>{corrections.filter(r=>r.status==='pending').map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-medium">{r.itemName} · {r.make || 'Generic'}</p><p className="text-sm text-muted-foreground">{r.fromQty} → {r.targetQty} {r.unit} · {r.requestedByName}</p><p className="text-sm">{r.reason}</p></div>{user.role==='admin' && <div className="flex gap-2">{(['approve','reject'] as const).map(decision=><Button key={decision} size="sm" variant={decision==='approve'?'default':'outline'} disabled={!!reviewing} onClick={async()=>{setReviewing(r.id);try{await reviewCorrection(r.id,decision);toast.success(decision==='approve'?'Stock correction approved':'Stock correction rejected');}catch(error){toast.error((error as Error).message)}finally{setReviewing(null)}}}>{decision==='approve'?'Approve':'Reject'}</Button>)}</div>}</div>)}</section>}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <SearchField className="min-w-48 basis-full sm:basis-0 sm:flex-1" value={q} onChange={setQ} placeholder="Search stock number, name, make, category or unit…" />
        <Select
          value={sort}
          onValueChange={(v) => {
            setSort(v as SortKey);
            localStorage.setItem("kuber-inventory-sort", v);
          }}
        >
          <SelectTrigger aria-label="Sort inventory" className="h-11 flex-1 sm:w-48 sm:flex-none">
            <ArrowUpDown className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex-1 text-left"><SelectValue /></span>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORTS) as SortKey[]).map((key) => (
              <SelectItem key={key} value={key}>{SORTS[key]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex gap-1 rounded-xl border bg-card p-1" role="group" aria-label="Layout">
          {(Object.keys(INVENTORY_VIEWS) as InventoryView[]).map((v) => {
            const { label, icon: Icon } = INVENTORY_VIEWS[v];
            return (
              <Button
                key={v}
                aria-label={label}
                title={label}
                aria-pressed={view === v}
                size={v === "category" ? "sm" : "icon"}
                variant={view === v ? "secondary" : "ghost"}
                className={v === "category" ? "h-9 px-2.5" : "size-9"}
                onClick={() => {
                  setView(v);
                  localStorage.setItem("kuber-inventory-view", v);
                }}
              >
                <Icon className="size-4" />
                {v === "category" && "Categories"}
              </Button>
            );
          })}
        </div>
      </div>
      {staff && <div className="flex gap-2"><Button variant={!showInactive ? "secondary" : "outline"} onClick={()=>{setShowInactive(false);setFilter("all")}}>Active items</Button><Button variant={showInactive ? "secondary" : "outline"} onClick={()=>{setShowInactive(true);setFilter("all")}}>Deactivated ({items.filter(i=>i.inactive).length})</Button></div>}
      <div role="tablist" aria-label="Stock availability" className="chip-row">
        {FILTERS.map(([key, label, dot]) => {
          const active = (filter || "all") === key;
          const count = searched.filter((i) => inFilter(available(i), key)).length;
          return (
            <button key={key} role="tab" aria-selected={active} onClick={() => setFilter(key)} className={"filter-chip" + (active ? " filter-chip-active" : "")}>
              {dot && <span className={"size-2 rounded-full " + dot} />}
              {label}
              <span className="filter-chip-count">{count}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>
          {filtered.length} of {items.filter(i => !!i.inactive === showInactive).length} items
          {(query || filter) && filtered.length !== items.length && (
            <button className="ml-2 font-medium text-primary hover:underline" onClick={clear}>Clear filters</button>
          )}
        </span>
        <span className="hidden items-center gap-3 sm:flex" aria-label="Stock level key">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-500" />10+</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-orange-400" />5–9</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-red-400" />1–4</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-red-600" />0</span>
        </span>
      </div>
      {!filtered.length && (view !== "category" || groups.length === 0) ? (
        <EmptyState
          icon={PackageSearch}
          title="No materials match"
          hint={query ? `Nothing matches “${q.trim()}” with this stock filter.` : "No items are in this stock range right now."}
          action={<Button variant="outline" onClick={clear}>Clear filters</Button>}
        />
      ) : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((i) => {
            const n = available(i);
            return (
              <article
                key={i.id}
                className={
                  "flex min-w-0 flex-col rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md" +
                  (n <= 0 ? " border-red-200 bg-gradient-to-b from-red-50/60 to-card" : "")
                }
              >
                <div className="flex min-w-0 items-start gap-3">
                  <ItemIcon name={i.name} icon={i.icon} badge className="size-12" />
                  <div className="min-w-0">
                    <h2 className="item-description font-semibold leading-snug">{i.name}</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">{i.make || "Generic"} · {i.category}{i.stockNo ? ` · Stock no. ${i.stockNo}` : ""}</p>
                    <CustomFieldSummary entity="inventory" kind={i.category} value={i.customFields}/>
                  </div>
                </div>
                <div className="mt-5 flex items-end justify-between gap-3">
                  <p className={"text-3xl leading-none font-semibold tabular-nums" + (n <= 0 ? " text-red-700" : "")}>
                    {n} <span className="text-sm font-normal text-muted-foreground">{i.unit}</span>
                  </p>
                  <StockPill n={n} />
                </div>
                <StockMeter n={n} className="mt-3" />
                {(i.reservedQty ?? 0) > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">{i.qty} on shelf · {i.reservedQty} reserved</p>
                )}
                {(staff || owner) && (
                  <div className="mt-auto pt-4">
                    <div className="flex items-center gap-1 border-t pt-3">
                      {actions(i, false)}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map(([key, group]) => {
            const rows = group.items.length === 0 ? (
              <p className="border-t px-4 py-5 text-sm text-muted-foreground">
                {query || filter ? "No items match the current filters." : "No items in this category."}
              </p>
            ) : (
              <>
                  <div className={"hidden gap-4 border-b bg-muted/60 px-4 py-2.5 text-xs font-medium tracking-wide text-muted-foreground uppercase sm:grid " + ((staff || owner) ? "sm:grid-cols-[minmax(0,1fr)_10rem_8rem_8.5rem]" : "sm:grid-cols-[minmax(0,1fr)_10rem_8rem]")}>
                    <span>Item</span>
                    <span>Available</span>
                    <span>Status</span>
                    {staff && <span className="sr-only">Actions</span>}
                  </div>
                  <ul className="divide-y">
                    {group.items.map((i) => {
                      const n = available(i);
                      return (
                        <li
                          key={i.id}
                          className={"grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition hover:bg-muted/40 " + ((staff || owner) ? "sm:grid-cols-[minmax(0,1fr)_10rem_8rem_8.5rem]" : "sm:grid-cols-[minmax(0,1fr)_10rem_8rem]")}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <ItemIcon name={i.name} icon={i.icon} badge className="size-9" />
                            <div className="min-w-0">
                              <p className="item-description text-sm leading-snug font-medium">{i.name}</p>
                              <p className="truncate text-xs text-muted-foreground">{i.make || "Generic"} · {i.category}{i.stockNo ? ` · Stock no. ${i.stockNo}` : ""}</p>
                              <CustomFieldSummary entity="inventory" kind={i.category} value={i.customFields}/>
                            </div>
                          </div>
                          <div className="text-right sm:text-left">
                            <p className={"text-sm font-semibold tabular-nums" + (n <= 0 ? " text-red-700" : "")}>
                              {n} <span className="font-normal text-muted-foreground">{i.unit}</span>
                              {(i.reservedQty ?? 0) > 0 && <span className="ml-1 text-xs font-normal text-muted-foreground">({i.reservedQty} reserved)</span>}
                            </p>
                            <StockMeter n={n} className="mt-1.5 ml-auto w-20 sm:ml-0 sm:w-28" />
                          </div>
                          <div className="hidden sm:block"><StockPill n={n} /></div>
                          {(staff || owner) && <div className="col-span-2 -mt-1 flex gap-1 pl-12 sm:col-span-1 sm:mt-0 sm:justify-end sm:pl-0">{actions(i, true)}</div>}
                        </li>
                      );
                    })}
                  </ul>
              </>
            );

            if (!group.label) {
              return <div key={key} className="overflow-hidden rounded-2xl border bg-card shadow-sm">{rows}</div>;
            }

            return (
              <details key={key} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <summary className="cursor-pointer px-4 py-3 font-semibold hover:bg-muted/40">
                  <span className="ml-2">{group.label}</span>
                  <span className="float-right text-xs leading-6 font-normal text-muted-foreground">
                    {group.items.length} {group.items.length === 1 ? "item" : "items"}
                  </span>
                </summary>
                {rows}
              </details>
            );
          })}
        </div>
      )}
      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v) setEditing(null);
        }}
      >
        <DialogContent className="max-w-xl max-h-[90dvh] overflow-y-auto">
          {editing && (
            <ItemForm
              key={editing === "new" ? "new" : editing.id}
              item={editing === "new" ? undefined : editing}
              onClose={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!receiving}
        onOpenChange={(v) => {
          if (!v) setReceiving(null);
        }}
      >
        <DialogContent>
          {receiving && (
            <ReceiveForm
              key={receiving.id}
              item={receiving}
              onClose={() => setReceiving(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <StockHistory item={history} onClose={() => setHistory(null)} />
      <RequestDialog open={request} onClose={() => setRequest(false)} />
    </div>
  );
}
function ItemForm({
  item,
  onClose,
}: {
  item?: InventoryItem;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState({
      name: item?.name || "",
      stockNo: item?.stockNo || "",
      make: item?.make || "",
      category: item?.category || "Stationery",
      unit: item?.unit || "nos",
      minQty: Math.max(1, item?.minQty || 1),
      qty: item?.qty || 0,
      icon: item?.icon || "auto",
      customFields: item?.customFields || {},
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const show = useBuiltinVisibility('inventory', draft.category);
  const set = (k: string, v: string | number) =>
    setDraft((s) => ({ ...s, [k]: v }));
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          if (item) {
            const { qty, ...patch } = draft;
            await useRegister.getState().updateItem(item.id, patch);
          } else await useRegister.getState().addItem(draft);
          toast.success(item ? "Item updated" : "Item added to catalogue");
          onClose();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{item ? "Edit item" : "New inventory item"}</DialogTitle>
        <DialogDescription>
          Names are suggested from your catalogue. Add a new make, category or
          unit inline.
        </DialogDescription>
      </DialogHeader>
      <Field label="Name">
        <ItemNameInput value={draft.name} onChange={(v) => set("name", v)} />
      </Field>
      <Field label="Stock number"><Input aria-label="Stock number" value={draft.stockNo} onChange={e=>set("stockNo", e.target.value)} placeholder="Stock number (optional)" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {show('make') && <Field label="Make">
          <CatalogSelect
            label="Make"
            kind="makes"
            value={draft.make}
            onChange={(v) => set("make", v)}
          />
        </Field>}
        <Field label="Category">
          <CatalogSelect
            label="Category"
            kind="categories"
            value={draft.category}
            onChange={(v) => set("category", v)}
          />
        </Field>
        <Field label="Unit">
          <CatalogSelect
            label="Unit"
            kind="units"
            value={draft.unit}
            onChange={(v) => set("unit", v)}
          />
        </Field>
        <Field label="Minimum quantity">
          <QuantityControl
            label="Minimum quantity"
            value={draft.minQty}
            onChange={(v) => set("minQty", v)}
          />
        </Field>
        {!item && (
          <Field label="Opening stock">
            <QuantityControl
              label="Opening stock"
              min={0}
              value={draft.qty}
              onChange={(v) => set("qty", v)}
            />
          </Field>
        )}
      </div>
      <CustomFields entity="inventory" kind={draft.category} value={draft.customFields} onChange={v=>setDraft(s=>({...s,customFields:v}))}/>
      {show('icon') && <Field label="Item icon">
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
          <Button
            type="button"
            size="icon"
            variant={draft.icon === "auto" ? "secondary" : "outline"}
            aria-label="Automatic icon"
            aria-pressed={draft.icon === "auto"}
            onClick={() => set("icon", "auto")}
          >
            <ItemIcon name={draft.name} badge className="size-8" />
          </Button>
          {(Object.keys(ITEM_ICONS) as (keyof typeof ITEM_ICONS)[]).map((key) => (
            <Button
              key={key}
              title={ICON_STYLES[key].label}
              aria-label={ICON_STYLES[key].label + " icon"}
              aria-pressed={draft.icon === key}
              type="button"
              size="icon"
              variant={draft.icon === key ? "secondary" : "outline"}
              onClick={() => set("icon", key)}
            >
              <ItemIcon icon={key} badge className="size-8" />
            </Button>
          ))}
        </div>
      </Field>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={busy}>{busy ? "Saving…" : "Save item"}</Button>
      </DialogFooter>
    </form>
  );
}
function ReceiveForm({
  item,
  onClose,
}: {
  item: InventoryItem;
  onClose: () => void;
}) {
  const [qty, setQty] = useState(1),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await useRegister.getState().receiveStock(item.id, qty, note);
          toast.success("Stock received");
          onClose();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Receive {item.name}</DialogTitle>
        <DialogDescription>
          {item.make} · {item.stockNo ? `Stock no. ${item.stockNo} · ` : ""}{item.qty} {item.unit} currently on shelf
        </DialogDescription>
      </DialogHeader>
      <QuantityControl value={qty} onChange={setQty} />
      <Input
        aria-label="Stock receipt reference"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="SAP / receipt reference (optional)"
      />
      <p className="rounded-xl bg-accent p-4 text-sm">
        After receipt:{" "}
        <strong>
          {item.qty + qty} {item.unit}
        </strong>
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={busy}>Add stock</Button>
      </DialogFooter>
    </form>
  );
}
