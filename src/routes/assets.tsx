import { NOT_AVAILABLE, isUnavailable, normalizeUnavailable } from "@/lib/store/availability";
import { SerialMatches } from "@/components/serial-matches";
import { CustomFields, CustomFieldSummary, isBuiltinVisible, useBuiltinVisibility } from '@/components/form-builder';
import { AssetWorkspace } from '@/components/asset-workspace';
import { isActiveAsset } from '@/lib/store/asset-status';
import { AssetLifecycleDialog } from '@/components/asset-lifecycle-dialog';
import { AssetRequests } from '@/components/asset-requests';
import { AssetBoards, AssetLayoutSwitch, AssetOverview, type AssetLayout } from '@/components/asset-visibility';
import { ItemIcon,CatalogSelect } from '@/components/catalog-controls';
import { useSession } from "@/lib/session";
import { MyAssets } from "@/components/employee-home";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeftRight, DoorOpen, MonitorSmartphone, Pencil, Plus, Power, RotateCcw, UserRound } from "lucide-react";
import { PersonAvatar } from "@/components/person-avatar";
import { toast } from "sonner";
import { AuditBoard } from "@/components/audit-board";
import { EmptyState } from "@/components/empty-state";
import { Field } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { SearchField } from "@/components/search-field";
import { AssetStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, formatDateTime } from "@/lib/format";
import { personName, useRegister } from "@/lib/store/use-register";
import { ASSET_KINDS, type Asset, type Person } from "@/lib/store/types";

export const Route = createFileRoute("/assets")({
  validateSearch: (s: Record<string, unknown>): { view?: string; layout?: AssetLayout } => ({
    view: ["store", "unallocated", "deactivated", "followup", "audit"].includes(String(s.view)) ? String(s.view) : undefined,
    layout: s.layout === "list" || s.layout === "workspace" || s.layout === "rooms" || s.layout === "people" ? s.layout : undefined,
  }),
  component: AssetsPage,
});

type AssetView = "followup" | "audit" | "register" | "unallocated" | "deactivated";

function AssetsPage() {
  const assets = useRegister((s) => s.assets);
  const kinds=useRegister(s=>s.catalogs?.assetKinds||[...ASSET_KINDS]);
  const people = useRegister((s) => s.people);
  const {view, layout = "workspace"}=Route.useSearch();
  const navigate=Route.useNavigate();
  const setLayout = (next: AssetLayout) => void navigate({ search: previous => ({ ...previous, layout: next }) });
  useEffect(()=>{setHolder("all");setRoom("all");setMode(view==="store"||view==="unallocated"?"unallocated":view==="deactivated"?"deactivated":view==="audit"?"audit":view==="followup"?"followup":"register");},[view]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [holder, setHolder] = useState("all");
  const [room, setRoom] = useState("all");
  const [mode, setMode] = useState<AssetView>("register");
  const [newPerson, setNewPerson] = useState<Person | null>(null);
  const [editing, setEditing] = useState<Asset | null | "new">(null);
  const [transfer, setTransfer] = useState<Asset | null>(null);
  const [swapA, setSwapA] = useState<string>("");
  const [detail, setDetail] = useState<Asset | null>(null);
  const [openSwap, setOpenSwap] = useState(false);
  const [lifecycle, setLifecycle] = useState<Asset | null>(null);
  const unallocated = assets.filter(asset=>isActiveAsset(asset)&&!asset.holderId);
  const deactivated = assets.filter(asset=>!isActiveAsset(asset));

  const visibility = useRegister(s => s.builtinFields);
  const followup = useMemo(() => new Set(assets.filter(asset => {
    const missing = (value?: string) => !value?.trim() || isUnavailable(value);
    return asset.temporaryAssetNo || missing(asset.assetNo)
      || (isBuiltinVisible(visibility, 'asset', asset.kind, 'asr') && missing(asset.asr))
      || (isBuiltinVisible(visibility, 'asset', asset.kind, 'serialNo') && missing(asset.serialNo));
  }).map(asset => asset.id)), [assets, visibility]);
  const [savedId, setSavedId] = useState("");
  const saved = assets.find(asset => asset.id === savedId);

  const scoped = useMemo(() => {
    const query = q.trim().toLowerCase();
    return assets
      .filter(a=>mode==="followup"?followup.has(a.id):mode==="unallocated"?isActiveAsset(a)&&!a.holderId:mode==="deactivated"?!isActiveAsset(a):true)
      .filter((a) => {
        if (holder === "all") return true;
        if (holder === "store") return !a.holderId && isActiveAsset(a);
        return a.holderId === holder;
      })
      .filter((a) => room === "all" || normalizeUnavailable(a.location.trim() || "Room not set").toLowerCase() === room.toLowerCase())
      .filter((a) => {
        if (!query) return true;
        const who = personName(people, a.holderId).toLowerCase();
        return `${a.assetNo} ${a.asr || ""} ${a.kind} ${a.make} ${a.model} ${a.acType || ""} ${a.capacity || ""} ${a.material || ""} ${a.notes} ${a.serialNo} ${a.sourceReference || ""} ${a.installedOn || ""} ${who} ${a.location}`
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => a.assetNo.localeCompare(b.assetNo));
  }, [assets, mode, holder, room, q, people, followup]);
  const filtered = useMemo(() => scoped.filter((a) => kind === "all" || a.kind === kind), [scoped, kind]);
  const kindCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of scoped) counts.set(a.kind, (counts.get(a.kind) || 0) + 1);
    const order = [...kinds, ...[...counts.keys()].filter((k) => !kinds.includes(k))];
    return order.filter((k) => counts.has(k) || k === kind).map((k) => [k, counts.get(k) || 0] as const);
  }, [scoped, kinds, kind]);
  const inMode = mode === "followup" ? followup.size : mode === "unallocated" ? unallocated.length : mode === "deactivated" ? deactivated.length : assets.length;
  const clearFilters = () => { setQ(""); setKind("all"); setHolder("all"); setRoom("all"); };
  const requests = useRegister((s) => s.assetRequests || []);
  const catalogRooms = useRegister((s) => s.catalogs?.rooms || []);
  const roomOptions = Array.from(new Set([
    ...catalogRooms,
    ...people.map(person => person.room?.trim()).filter((value): value is string => !!value),
    ...assets.map(asset => asset.location.trim() || "Room not set"),
  ].map(normalizeUnavailable))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const board = mode === "register" ? layout : "list";
  const visible = board === "list" ? filtered : filtered.filter((asset) => isActiveAsset(asset));
  const broad = !q.trim() && kind === "all" && holder === "all" && room === "all";

  const user=useSession(s=>s.user)!;
  if(user.role === 'employee')return <div className="space-y-6"><MyAssets/><AssetRequests/></div>;
  return (
    <div className={"mx-auto space-y-6 " + (layout === "workspace" ? "max-w-[1600px]" : "max-w-6xl")}>
      <PageHeader
        eyebrow="Register"
        title="Assets"
        description="Maintain ASR, description, make, ID, room and allocation for computers, air conditioners and furniture."
        actions={
          <>
            {user.role === "admin" && <Button variant="outline" onClick={() => setOpenSwap(true)}>
              <ArrowLeftRight className="size-4" />
              Swap two
            </Button>}
            <Button onClick={() => { setNewPerson(null); setEditing("new"); }}>
              <Plus className="size-4" />
              Add asset
            </Button>
          </>
        }
      />

      {saved && editing === null && <SavedAsset asset={saved} edit={() => setEditing(saved)}/>}
      <div className="flex flex-col gap-3">
        <Tabs value={mode} onValueChange={value => {setMode(value as AssetView);setHolder("all");void navigate({search:previous=>({...previous,view:value==="register"?undefined:value})});}}>
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="audit">Audit</TabsTrigger>
            <TabsTrigger value="register">All assets ({assets.length})</TabsTrigger>
            <TabsTrigger value="unallocated">Unallocated ({unallocated.length})</TabsTrigger>
            <TabsTrigger value="followup">Needs follow-up ({followup.size})</TabsTrigger>
            <TabsTrigger value="deactivated">Deactivated ({deactivated.length})</TabsTrigger>
          </TabsList>
        </Tabs>
        {mode === "register" ? <AssetLayoutSwitch value={layout} onChange={setLayout} /> : null}
        <div className={mode === "audit" || board === "workspace" ? "hidden" : "flex flex-wrap gap-2 sm:gap-3"}>
          <SearchField
            value={q}
            onChange={setQ}
            placeholder="Search number, ASR, make, person or room"
            className="min-w-48 basis-full sm:basis-0 sm:flex-1"
          />
          <Select value={room} onValueChange={setRoom}>
            <SelectTrigger aria-label="Filter room" className="min-w-0 flex-1 sm:w-48 sm:flex-none">
              <DoorOpen className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-left"><SelectValue /></span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All rooms</SelectItem>
              {roomOptions.map(label => <SelectItem value={label} key={label}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          {(mode === "register" || mode === "followup") && <Select value={holder} onValueChange={setHolder}>
            <SelectTrigger aria-label="Filter holder" className="min-w-0 flex-1 sm:w-52 sm:flex-none">
              <UserRound className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-left"><SelectValue placeholder="Holder" /></span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Everyone</SelectItem>
              <SelectItem value="store">Unassigned</SelectItem>
              {people
                .filter((p) => p.status === "active" && p.id !== "p_admin")
                .map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>}
        </div>
        {mode !== "audit" && board !== "workspace" && (
          <div role="tablist" aria-label="Asset type" className="chip-row">
            <button role="tab" aria-selected={kind === "all"} onClick={() => setKind("all")} className={"filter-chip" + (kind === "all" ? " filter-chip-active" : "")}>
              All types<span className="filter-chip-count">{scoped.length}</span>
            </button>
            {kindCounts.map(([k, count]) => (
              <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(kind === k ? "all" : k)} className={"filter-chip" + (kind === k ? " filter-chip-active" : "")}>
                <ItemIcon name={k} className="size-4" />
                {k}<span className="filter-chip-count">{count}</span>
              </button>
            ))}
          </div>
        )}
        {mode !== "audit" && board !== "workspace" && (
          <p className="text-xs text-muted-foreground">
            {filtered.length} of {inMode} assets
            {!(broad && kind === "all") && <button className="ml-2 font-medium text-primary hover:underline" onClick={clearFilters}>Clear filters</button>}
          </p>
        )}
      </div>

      {mode === "register" && board !== "workspace" && visible.some(isActiveAsset) && <AssetOverview assets={visible.filter(isActiveAsset)} />}
      {mode === "audit" ? (
        <AuditBoard />
      ) : board === "workspace" ? (
        <AssetWorkspace onOpen={setDetail} onAdd={person => { setNewPerson(person || null); setEditing("new"); }} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={MonitorSmartphone}
          title={mode==="deactivated"?"No deactivated assets match":mode==="unallocated"?"No unallocated assets match":"No assets match"}
          hint={board !== "list" && filtered.length > 0 ? "These matches are deactivated. Open the Deactivated tab to see them." : mode==="deactivated"?"Deactivated assets remain here with their history.":"Add assets using their ASR and identification details."}
          action={
            <Button onClick={() => { setNewPerson(null); setEditing("new"); }}>
              <Plus className="size-4" />
              Add asset
            </Button>
          }
        />
      ) : board !== "list" ? (
        <AssetBoards
          layout={board}
          assets={visible}
          people={people}
          requests={requests}
          catalogRooms={catalogRooms}
          broad={broad}
          onOpen={setDetail}
          onChangeAllocation={setTransfer}
          onEdit={setEditing}
          onShowPerson={(personId) => { setHolder(personId); setLayout("list"); }}
          onShowRoom={(next) => { setRoom(next); setLayout("list"); }}
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl bg-card shadow-[var(--shadow-border)] md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/60 text-left text-xs tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Asset no.</th>
                  <th className="px-4 py-3 font-medium">Kind / make</th>
                  <th className="px-4 py-3 font-medium">With</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((asset) => (
                  <tr key={asset.id} className="border-b border-border transition-colors last:border-0 hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className="font-mono font-medium hover:underline"
                        onClick={() => setDetail(asset)}
                      >
                        {asset.assetNo}
                      </button>
                      <p className="text-xs text-muted-foreground">ASR {asset.asr || "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3"><ItemIcon name={asset.kind} badge className="size-10"/><span className="item-description">{asset.kind} · {asset.make} {asset.model}</span></div>
                    </td>
                    <td className="px-4 py-3">
                      {asset.holderId ? (
                        <span className="flex items-center gap-2"><PersonAvatar name={personName(people, asset.holderId)} className="size-7 text-[10px]" />{personName(people, asset.holderId)}</span>
                      ) : (
                        <span className="text-muted-foreground italic">Unallocated</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{asset.location ? <span className="flex items-center gap-1.5"><DoorOpen className="size-3.5 shrink-0" />{asset.location}</span> : "—"}</td>
                    <td className="px-4 py-3">
                      <AssetStatusBadge status={asset.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {isActiveAsset(asset) && <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => setTransfer(asset)}><ArrowLeftRight /> {asset.holderId ? "Change allocation" : "Allocate"}</Button>}
                        {asset.status === 'deactivated' && user.role === 'admin' && <Button size="sm" variant="outline" onClick={() => setLifecycle(asset)}><RotateCcw /> Reactivate</Button>}
                        {isActiveAsset(asset) && asset.status !== 'condemned' && <Button size="sm" variant="ghost" className="size-9 p-0 text-muted-foreground hover:text-destructive" title="Deactivate" aria-label={"Deactivate " + asset.assetNo} onClick={() => setLifecycle(asset)}><Power /></Button>}
                        <Button size="sm" variant="ghost" className="size-9 p-0" title="Edit" aria-label={"Edit " + asset.assetNo} onClick={() => setEditing(asset)}>
                          <Pencil />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden">
            {filtered.map((asset) => (
              <li key={asset.id}>
                <Card>
                  <CardContent className="flex flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" className="flex min-w-0 items-start gap-3 text-left" onClick={() => setDetail(asset)}><ItemIcon name={asset.kind} badge className="size-10"/><span className="min-w-0 item-description">
                        <p className="font-mono font-medium">{asset.assetNo}</p>
                        <p className="text-sm text-muted-foreground">
                          {asset.kind} · {asset.make} {asset.model}
                        </p></span>
                      </button>
                      <AssetStatusBadge status={asset.status} />
                    </div>
                    <p className="text-sm">
                      {personName(people, asset.holderId)}
                      {asset.location ? ` · ${asset.location}` : ""}
                    </p>
                    <div className="flex gap-2">
                      {isActiveAsset(asset) && <Button size="sm" className="flex-1" variant="outline" onClick={() => setTransfer(asset)}><ArrowLeftRight /> {asset.holderId ? "Change allocation" : "Allocate"}</Button>}
                      {asset.status !== 'condemned' && (asset.status !== 'deactivated' || user.role === 'admin') && <Button size="sm" variant="outline" onClick={() => setLifecycle(asset)}>{asset.status === 'deactivated' ? <><RotateCcw /> Reactivate</> : <><Power /> Deactivate</>}</Button>}
                      <Button size="sm" variant="ghost" onClick={() => setEditing(asset)}>
                        <Pencil /> Edit
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      <AssetRequests/>
      {lifecycle && <AssetLifecycleDialog key={lifecycle.id+':'+lifecycle.status} asset={lifecycle} onClose={()=>setLifecycle(null)}/>}
      <AssetDialog
        onSaved={setSavedId}
        initialRoom={room === "all" || room === "Room not set" ? "Store" : room}
        initialPerson={editing === "new" ? newPerson : null}
        asset={editing === "new" ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
      />
      <TransferDialog asset={transfer} onClose={() => setTransfer(null)} />
      <SwapDialog
        open={openSwap}
        initialA={swapA}
        onClose={() => {
          setOpenSwap(false);
          setSwapA("");
        }}
      />
      <AssetDetailDialog
        canSwap={user.role === 'admin'}
        onLifecycle={() => {if(detail)setLifecycle(detail);setDetail(null);}}
        asset={detail}
        onClose={() => setDetail(null)}
        onTransfer={() => {
          if (detail) setTransfer(detail);
          setDetail(null);
        }}
        onSwap={() => {
          if (detail) setSwapA(detail.id);
          setDetail(null);
          setOpenSwap(true);
        }}
      />
    </div>
  );
}

function SavedAsset({asset, edit}: {asset: Asset; edit: () => void}) {
  return <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
    <span>Last saved: {asset.kind} · {asset.assetNo} · {asset.location || "Room not set"}</span>
    <Button size="sm" variant="outline" onClick={edit}>Edit last saved asset</Button>
  </div>;
}

function AssetDialog({
  onSaved,
  initialPerson,
  initialRoom,
  asset,
  open,
  onClose,
}: {
  onSaved?: (id: string) => void;
  initialPerson?: Person | null;
  initialRoom: string;
  asset: Asset | null;
  open: boolean;
  onClose: () => void;
}) {
  const people = useRegister((s) => s.people);
  const useMakes = useRegister(s => s.assets);
  const addAsset = useRegister((s) => s.addAsset);
  const updateAsset = useRegister((s) => s.updateAsset);
  const activePeople = people.filter((p) => p.status === "active" && p.id !== "p_admin");
  const [customFields, setCustomFields] = useState<Record<string,string>>({});
  const [assetNo, setAssetNo] = useState("");
  const [kind, setKind] = useState<string>(ASSET_KINDS[0]);
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [serialNo, setSerialNo] = useState("");
  const [holderId, setHolderId] = useState("store");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [asr, setAsr] = useState("");
  const [installedOn, setInstalledOn] = useState("");
  const [sourceReference, setSourceReference] = useState("");
  const [acType, setAcType] = useState("");
  const [capacity, setCapacity] = useState("");
  const [material, setMaterial] = useState("");
  const [busy, setBusy] = useState(false);
  const user = useSession(s=>s.user)!;
  const canAllocate = !asset || (user.role === 'admin' && isActiveAsset(asset));
  const isAc = /air.?condition|^ac$/i.test(kind);
  const isFurniture = /^(chair|sofa|table|cupboard|desk|cabinet)$/i.test(kind.trim());
  const show = useBuiltinVisibility('asset', kind);

  const [entryIndex, setEntryIndex] = useState(0);
  const [lastId, setLastId] = useState("");
  const [correction, setCorrection] = useState<Asset | null>(null);
  const [previousRoom, setPreviousRoom] = useState("");
  const lastAsset = useMakes.find(row => row.id === lastId);
  async function save(next: "close" | "blank" | "similar") {
    if (!assetNo.trim()) {
      toast.error("Asset number is required");
      return;
    }
    const missing = [
      !kind && "Kind",
      !asset && show('asr') && !asr && "ASR",
      !asset && show('make') && !make.trim() && "Make",
      !asset && show('model') && !model.trim() && "Description / name",
      !asset && holderId === 'store' && !location && "Physical room / store location",
      !asset && isAc && show('acType') && !acType && "Air conditioner type",
      !asset && isAc && show('capacity') && !capacity && "Capacity",
      !asset && isFurniture && show('material') && !material && "Material",
    ].filter(Boolean);
    if (missing.length) {
      toast.error("Please complete: " + missing.join(", "));
      return;
    }
    setBusy(true);
    try {
      const holder = holderId === "store" ? null : holderId;
      const status = holder ? "in-use" : "in-store";
      if (asset) {
        await updateAsset(asset.id, {
          customFields,
          temporaryAssetNo: assetNo === NOT_AVAILABLE,
          assetNo: assetNo.trim(),
          kind,
          asr, acType, capacity, material,
          make: make.trim(),
          model: model.trim(),
          serialNo: serialNo.trim(),
          installedOn,
          sourceReference: sourceReference.trim(),
          holderId: holder,
          location: location.trim(),
          notes: notes.trim(),
          status,
        });
        toast.success("Asset updated");
      } else {
        const savedId = await addAsset({
          customFields,
          temporaryAssetNo: assetNo === NOT_AVAILABLE,
          assetNo: assetNo.trim(),
          kind,
          asr, acType: isAc ? acType : '', capacity: isAc ? capacity : '', material: isFurniture ? material : '',
          make: make.trim(),
          model: model.trim(),
          serialNo: serialNo.trim(),
          installedOn,
          sourceReference: sourceReference.trim(),
          holderId: holder,
          location: location.trim(),
          notes: notes.trim(),
          status,
        });
        setLastId(savedId);
        onSaved?.(savedId);
        toast.success("Asset added");
      }
      if (next !== "close" && !asset) {
        setAssetNo("");
        setPreviousRoom("");
        if (next === "blank") {
          setKind(ASSET_KINDS[0]);
          setMake("");
          setModel("");
          setMaterial("");
          setAcType("");
          setCapacity("");
        }
        setAsr("");
        setSerialNo("");
        setInstalledOn("");
        setSourceReference("");
        setNotes("");
        setCustomFields({});
        setEntryIndex(index => index + 1);
      } else onClose();
    } catch(error) { toast.error((error as Error).message); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent
        className="max-w-xl max-h-[90vh] overflow-y-auto"
        onOpenAutoFocus={() => {
          setLastId("");
          setPreviousRoom("");
          setCustomFields(asset?.customFields ?? {});
          setAssetNo(asset?.temporaryAssetNo ? NOT_AVAILABLE : normalizeUnavailable(asset?.assetNo ?? ""));
          setKind(asset?.kind ?? ASSET_KINDS[0]);
          setMake(asset?.make ?? "");
          setModel(asset?.model ?? "");
          setSerialNo(normalizeUnavailable(asset?.serialNo ?? ""));
          setHolderId(asset?.holderId ?? initialPerson?.id ?? "store");
          setLocation(asset?.location ?? (initialPerson ? initialPerson.room || "" : initialRoom));
          setNotes(asset?.notes ?? "");
          setAsr(normalizeUnavailable(asset?.asr ?? ""));
          setInstalledOn(asset?.installedOn ?? "");
          setSourceReference(asset?.sourceReference ?? "");
          setAcType(asset?.acType ?? "");
          setCapacity(asset?.capacity ?? "");
          setMaterial(asset?.material ?? "");
        }}
      >
        <DialogHeader>
          <DialogTitle>{asset ? "Edit asset" : "Add asset"}</DialogTitle>
          <DialogDescription>
            For older items, choose Not available for missing numbers. Choose a physical room or select an employee to use their room.
          </DialogDescription>
        </DialogHeader>
        {!asset && lastAsset && <SavedAsset asset={lastAsset} edit={() => setCorrection(lastAsset)}/>}
        {correction && <AssetDialog key={correction.id} open initialRoom="" asset={correction} onClose={() => setCorrection(null)}/>}
        <div key={entryIndex} className="grid gap-4 sm:grid-cols-2">
          {show('asr') && <Field label="ASR"><CatalogSelect allowUnavailable label="ASR" kind="asrs" value={asr} onChange={setAsr}/></Field>}
          <Field label="ID"><CatalogSelect allowUnavailable label="Asset ID" kind="assetIds" value={assetNo} onChange={setAssetNo}/>{assetNo === NOT_AVAILABLE && <small>{asset?.temporaryAssetNo ? "Register reference: " + asset.assetNo : "A temporary register reference will be created."}</small>}</Field>
          <Field label="Kind">
            <CatalogSelect label="Asset type" kind="assetKinds" value={kind} onChange={v=>{setKind(v);if(!asset)setMake("");}}/>
          </Field>
          {show('make') && <Field label="Make" htmlFor="as-make">
            <input list="asset-kind-makes" aria-label="Make" className="h-10 w-full rounded-lg border bg-background px-3" value={make} onChange={e=>setMake(e.target.value)} placeholder="Select or enter make"/><datalist id="asset-kind-makes">{[...new Set(useMakes.filter(a=>a.kind.toLowerCase()===kind.toLowerCase()).map(a=>a.make).filter(Boolean))].map(m=><option key={m} value={m}/>)}</datalist>
          </Field>}
          {show('model') && <Field label="Description / name" htmlFor="as-model">
            <Input id="as-model" value={model} onChange={(e) => setModel(e.target.value)} />
          </Field>}
          {show('serialNo') && <Field label="Serial no."><CatalogSelect allowUnavailable label="Serial no." kind="serials" value={serialNo} onChange={setSerialNo}/></Field>}
          {show('serialNo') && <SerialMatches serial={serialNo} assetId={asset?.id} onOpen={setCorrection}/>}
          {show('installedOn') && <Field label="Installation date" htmlFor="as-installed">
            <Input id="as-installed" type="date" value={installedOn} onChange={(e) => setInstalledOn(e.target.value)} />
          </Field>}
          {isAc && <>
            {show('acType') && <Field label="Air conditioner type"><CatalogSelect label="AC type" kind="acTypes" value={acType} onChange={setAcType}/></Field>}
            {show('capacity') && <Field label="Capacity (tonnes)"><CatalogSelect label="Capacity" kind="capacities" value={capacity} onChange={setCapacity}/></Field>}
          </>}
          {isFurniture && show('material') && <Field label="Material"><CatalogSelect label="Material" kind="materials" value={material} onChange={setMaterial}/></Field>}
          <Field label="With">
            <Select disabled={!canAllocate} value={holderId} onValueChange={v=>{setPreviousRoom(holderId === "store" ? location : previousRoom || location);setHolderId(v);setLocation(v==="store"?(previousRoom || "Store"):people.find(p=>p.id===v)?.room||"");}}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="store">Unassigned (choose room below)</SelectItem>
                {activePeople.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={holderId === "store" ? "Physical room / store location" : "Room · follows holder"} className="sm:col-span-2">
            {holderId === "store" ? <CatalogSelect label="Room no." kind="rooms" disabled={!canAllocate} value={location} onChange={setLocation}/> : <Input aria-label="Room follows holder" disabled value={location || "Room not set"}/>}
          </Field>
          {show('sourceReference') && <Field label="Source reference" htmlFor="as-source" className="sm:col-span-2">
            <Input id="as-source" value={sourceReference} maxLength={2000} onChange={(e) => setSourceReference(e.target.value)} />
          </Field>}
          {holderId !== "store" && previousRoom && previousRoom !== location && <p role="status" className="sm:col-span-2 text-sm">Assigning this asset changes its recorded room from {previousRoom} to {location || "Room not set"}.</p>}
          {holderId !== "store" && <p className="text-xs text-muted-foreground sm:col-span-2">To correct this room, use Edit room on the employee’s Allocation workspace card. Saving the employee’s room updates their assigned assets.</p>}
          <CustomFields entity="asset" kind={kind} value={customFields} onChange={setCustomFields}/>
          {show('notes') && <Field label="Remarks" htmlFor="as-notes" className="sm:col-span-2">
            <Textarea id="as-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>}
        </div>
        <DialogFooter className="sm:flex-wrap">
          <Button disabled={busy} variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() => void save("close")}
          >
            Save
          </Button>
          {!asset && <Button disabled={busy} onClick={() => void save("blank")}>Save and add next</Button>}
          {!asset && <Button disabled={busy} variant="outline" onClick={() => void save("similar")}>Add another like this</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TransferDialog({ asset, onClose }: { asset: Asset | null; onClose: () => void }) {
  const allPeople = useRegister((s) => s.people);
  const people = allPeople.filter((p) => p.status === "active" && p.id !== "p_admin").sort((a, b) => a.name.localeCompare(b.name));
  const saveAssetChange = useRegister(s => s.saveAssetChange);
  const approval = useRegister(s => s.settings.assetApprovalRequired === true);
  const [to, setTo] = useState("store");
  const [note, setNote] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const next = to === "store" ? null : to;
  const changed = !!asset && (asset.holderId !== next || asset.location.trim() !== location.trim());

  return (
    <Dialog open={Boolean(asset)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        onOpenAutoFocus={() => {
          setTo(asset?.holderId ?? "store");
          setNote("");
          setLocation(asset?.location ?? "");
        }}
      >
        <DialogHeader>
          <DialogTitle>{asset?.holderId ? "Change allocation for" : "Allocate"} {asset?.assetNo}</DialogTitle>
          <DialogDescription>
            Choose the holder. Allocated assets follow the holder’s room. {approval ? "An independent approver reviews the change." : "Saving updates the allocation immediately."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="Now with">
            <p className="text-sm">{asset ? [personName(allPeople, asset.holderId), asset.location].filter(Boolean).join(" · ") : ""}</p>
          </Field>
          <Field label="Move to">
            <Select value={to} onValueChange={value => {
              setTo(value);
              setLocation(value === "store" ? "Store" : people.find(person => person.id === value)?.room || "");
            }}>
              <SelectTrigger aria-label="New holder">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="store">Store</SelectItem>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {p.personnelNo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={next ? "Room · follows holder" : "Store location"}>{next ? <Input aria-label="Room follows holder" disabled value={location || "Room not set"}/> : <CatalogSelect label="Room no." kind="rooms" value={location} onChange={setLocation}/>}</Field>
          <Field label="Note" htmlFor="tr-note">
            <Input
              id="tr-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Retirement, new issue, cabin shift…"
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !changed || (!next && !location.trim())}
            onClick={async () => {
              if (!asset) return;
              if (!next && !location.trim()) { toast.error("Select a store location."); return; }
              setBusy(true);
              try {
                const requestType = asset.holderId === next ? "Room change" : next ? "Transfer" : "Return to store";
                await saveAssetChange({
                  approvalRequired: approval,
                  assetId: asset.id,
                  toHolderId: next,
                  room: location.trim(),
                  requestType,
                  reason: note.trim() || requestType,
                });
                toast.success(approval ? "Submitted for in-charge approval" : "Allocation saved");
                onClose();
              } catch(error) { toast.error((error as Error).message); } finally { setBusy(false); }
            }}
          >
            {approval ? "Submit for approval" : "Save allocation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SwapDialog({
  open,
  initialA,
  onClose,
}: {
  open: boolean;
  initialA: string;
  onClose: () => void;
}) {
  const assets = useRegister((s) => s.assets);
  const people = useRegister((s) => s.people);
  const swapAssets = useRegister((s) => s.swapAssets);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [note, setNote] = useState("Holders swapped");

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        onOpenAutoFocus={() => {
          setA(initialA || assets[0]?.id || "");
          setB(assets[1]?.id || "");
          setNote("Holders swapped");
        }}
      >
        <DialogHeader>
          <DialogTitle>Swap two machines</DialogTitle>
          <DialogDescription>
            Each person keeps their seat; only the asset numbers move. Typical at quarterly review.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="First asset">
            <Select value={a} onValueChange={setA}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assets.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.assetNo} · {personName(people, x.holderId)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Second asset">
            <Select value={b} onValueChange={setB}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assets.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.assetNo} · {personName(people, x.holderId)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Note" htmlFor="sw-note">
            <Input id="sw-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              if (!a || !b || a === b) {
                toast.error("Pick two different assets");
                return;
              }
              await swapAssets(a, b, note.trim());
              toast.success("Holders swapped");
              onClose();
            }}
          >
            Swap holders
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssetDetailDialog({
  onLifecycle,
  canSwap,
  asset,
  onClose,
  onTransfer,
  onSwap,
}: {
  asset: Asset | null;
  onClose: () => void;
  onTransfer: () => void;
  onSwap: () => void;
  canSwap: boolean;
  onLifecycle: () => void;
}) {
  const people = useRegister((s) => s.people);
  const events = useRegister((s) => s.events);
  const history = asset ? events.filter((e) => e.assetId === asset.id) : [];

  return (
    <Dialog open={Boolean(asset)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        {asset ? (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3"><ItemIcon name={asset.kind} badge className="size-12"/><DialogTitle className="item-description font-mono">{asset.assetNo}</DialogTitle></div>
              <DialogDescription>
                {asset.kind} · {asset.make} {asset.model}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2 text-sm">
              <p><span className="text-muted-foreground">ASR</span> {asset.asr || "—"}</p>
              {asset.installedOn && <p>Installation date {asset.installedOn}</p>}
              {asset.sourceReference && <p className="break-words">Source {asset.sourceReference}</p>}
              {asset.acType && <p>AC type {asset.acType} · {asset.capacity} tonnes</p>}
              {asset.material && <p>Material {asset.material}</p>}
              <p>
                <span className="text-muted-foreground">Serial</span> {asset.serialNo || "—"}
              </p>
              <p>
                <span className="text-muted-foreground">With</span> {personName(people, asset.holderId)}
              </p>
              <p>
                <span className="text-muted-foreground">Location</span> {asset.location || "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Updated</span> {formatDate(asset.updatedAt)}
              </p>
              <AssetStatusBadge status={asset.status}/>
              {asset.deactivationReason && <p className="text-muted-foreground">Last deactivation · {asset.deactivationReason}{asset.deactivatedAt ? ` · ${formatDateTime(asset.deactivatedAt)}` : ''}</p>}
              {asset.notes ? <p className="text-muted-foreground">{asset.notes}</p> : null}
              <CustomFieldSummary entity="asset" kind={asset.kind} value={asset.customFields}/>
            </div>
            <div className="flex gap-2">
              {isActiveAsset(asset) && <Button size="sm" onClick={onTransfer}>{asset.holderId ? "Change allocation" : "Allocate"}</Button>}
              {asset.status !== 'condemned' && (asset.status !== 'deactivated' || canSwap) && <Button size="sm" variant="outline" onClick={onLifecycle}>{asset.status === 'deactivated' ? 'Reactivate' : 'Deactivate'}</Button>}
              {canSwap && isActiveAsset(asset) && <Button size="sm" variant="outline" onClick={onSwap}>
                Swap
              </Button>}
            </div>
            <div>
              <p className="mb-2 text-xs tracking-wide text-muted-foreground uppercase">History</p>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">No moves recorded.</p>
              ) : (
                <ul className="space-y-2">
                  {history.map((ev) => (
                    <li key={ev.id} className="text-sm">
                      <Badge variant="outline" className="mr-2 normal-case">
                        {ev.type}
                      </Badge>
                      {personName(people, ev.fromHolderId)} → {personName(people, ev.toHolderId)}
                      <span className="block text-xs text-muted-foreground">
                        {formatDateTime(ev.at)}
                        {ev.note ? ` · ${ev.note}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
