import { confirmRoomChange } from "@/lib/confirm-room-change";
import { ResetPasswordDialog } from '@/components/admin-notifications';
import { CatalogSelect } from '@/components/catalog-controls';
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { DoorOpen, MonitorSmartphone, Plus, Users } from "lucide-react";
import { PersonAvatar } from "@/components/person-avatar";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { Field } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { SearchField } from "@/components/search-field";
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
import { useRegister, refreshRegister } from "@/lib/store/use-register";
import { api, useSession } from "@/lib/session";
import type { Person } from "@/lib/store/types";

export const Route = createFileRoute("/people")({ component: PeoplePage });

function PeoplePage() {
  const isAdmin = useSession(s => s.user?.role === "admin");
  const people = useRegister((s) => s.people);
  const assets = useRegister((s) => s.assets);
  const [q, setQ] = useState("");
  const [inline, setInline] = useState<string|null>(null);
  const [roles, setRoles] = useState<Record<string,string>>({});
  const loadRoles = () => api<{person_id:string;role:string}[]>('/account-roles').then(rows=>setRoles(Object.fromEntries(rows.map(r=>[r.person_id,r.role]))));
  useEffect(()=>{if(isAdmin)void loadRoles().catch(e=>toast.error(e.message));},[isAdmin]);
  const [tab, setTab] = useState<"active" | "retired" | "all">("active");
  const [editing, setEditing] = useState<Person | null | "new">(null);
  const [reset,setReset]=useState<Person|null>(null);
  const [retiring, setRetiring] = useState<Person | null>(null);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return people
      .filter((p) => (tab === "all" ? true : p.status === tab))
      .filter((p) => {
        if (!query) return true;
        return `${p.personnelNo} ${p.sailPersonnelNo || ""} ${p.name} ${p.designation} ${p.room || ""} ${p.roomName || ""} ${p.section}`.toLowerCase().includes(query);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [people, q, tab]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Holders"
        title="Manage users"
        description="Add users and update their contact and room details."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Add user
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="retired">Retired</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <SearchField
          value={q}
          onChange={setQ}
          placeholder="Search name, personnel number, designation, section or room"
          className="sm:ml-auto sm:max-w-sm sm:flex-1"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No people in this list"
          action={
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              Add user
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {filtered.map((person) => {
            const held = assets.filter((a) => a.holderId === person.id);
            const retired = person.status === "retired";
            return (
              <li key={person.id}>
                <Card className="h-full">
                  <CardContent className="flex h-full flex-col gap-3 p-4">
                    <div className="flex items-start gap-3">
                      <PersonAvatar name={person.name} muted={retired} className="size-11 text-sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold leading-tight">{person.name}</p>
                          {retired && <Badge variant="cancelled">Retired</Badge>}
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {[person.designation, person.section].filter(Boolean).join(" · ") || "No designation"}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="meta-chip">RSP <b>{person.personnelNo || "—"}</b></span>
                      {person.sailPersonnelNo && <span className="meta-chip">SAIL <b>{person.sailPersonnelNo}</b></span>}
                      <span className={"meta-chip" + (person.room ? "" : " meta-chip-empty")}><DoorOpen className="size-3.5" />{person.room || "No room number"}{person.roomName ? ` · ${person.roomName}` : ""}</span>
                      <span className={"meta-chip" + (held.length ? "" : " meta-chip-empty")}><MonitorSmartphone className="size-3.5" />{held.length} asset{held.length === 1 ? "" : "s"}</span>
                    </div>
                    {held.length > 0 && (
                      <p className="truncate font-mono text-xs text-muted-foreground" title={held.map((a) => a.assetNo).join(", ")}>
                        {held.slice(0, 4).map((a) => a.assetNo).join(" · ")}
                        {held.length > 4 ? ` +${held.length - 4} more` : ""}
                      </p>
                    )}
                    {inline === person.id && <InlinePersonEditor person={person} role={roles[person.id] || 'employee'} onDone={()=>setInline(null)} onRolesChanged={loadRoles}/>}
                    {(person.mobile || person.email) && <p className="text-sm text-muted-foreground">{[person.mobile, person.email].filter(Boolean).join(" · ")}</p>}
                    <div className="mt-auto flex flex-wrap gap-2 border-t pt-3">
                      {isAdmin && <Button size="sm" variant="outline" onClick={()=>setReset(person)}>Reset password</Button>}<Button size="sm" variant="outline" onClick={() => setInline(inline === person.id ? null : person.id)}>
                        {inline === person.id ? 'Close edit' : 'Edit user'}
                      </Button>
                      {isAdmin && person.status === "active" ? (
                        <Button size="sm" variant="ghost" onClick={() => setRetiring(person)}>
                          Retire
                        </Button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <PersonDialog
        person={editing === "new" ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
      />
      {isAdmin && <><ResetPasswordDialog person={reset} onClose={()=>setReset(null)}/><RetireDialog person={retiring} onClose={() => setRetiring(null)} /></>}
    </div>
  );
}

const userFields = [['name','Name'],['personnelNo','Personnel number / login'],['sailPersonnelNo','SAIL personnel number'],['designation','Designation'],['section','Section'],['room','Room number'],['roomName','Room name'],['mobile','Mobile'],['email','Email'],['address','Address'],['officeIntercom','Office intercom'],['residenceIntercom','Residence intercom'],['officeBsnl','Office BSNL'],['residenceBsnl','Residence BSNL']] as const;
function InlinePersonEditor({person,role,onDone,onRolesChanged}:{person:Person;role:string;onDone:()=>void;onRolesChanged:()=>Promise<void>}) {
  const update = useRegister(s => s.updatePerson);
  const user = useSession(s => s.user)!;
  const isAdmin = user.role === "admin";
  const [draft, setDraft] = useState<Partial<Person>>(person);
  const [nextRole, setNextRole] = useState(role);
  const [busy, setBusy] = useState(false);
  const canChangeRole = person.id !== user.personId && person.status === "active";

  return <div className="space-y-3 rounded-xl border bg-muted/30 p-3">
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault();
      const patch = Object.fromEntries(userFields
        .filter(([key]) => isAdmin || key !== "personnelNo")
        .map(([key]) => [key, String(draft[key] || "").trim()]));
      if (!confirmRoomChange(person, patch.room)) return;
      setBusy(true);
      try {
        await update(person.id, patch);
        toast.success("User details saved");
        onDone();
      } catch (error) { toast.error((error as Error).message); }
      finally { setBusy(false); }
    }}>
      <div className="grid gap-2 sm:grid-cols-2">
        {userFields.map(([key, label]) => <label key={key} className="space-y-1 text-xs font-medium">{label}
          <Input aria-label={label + " for " + person.name} value={String(draft[key] || "")}
            required={key === "name" || key === "personnelNo"} readOnly={!isAdmin && key === "personnelNo"}
            onChange={event => setDraft(current => ({...current, [key]: event.target.value}))} />
        </label>)}
      </div>
      <div className="flex gap-2">
        <Button disabled={busy} size="sm" type="submit">Save details</Button>
        <Button disabled={busy} size="sm" type="button" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
    {isAdmin && <div className="space-y-2 border-t pt-3">
      <label className="block text-xs font-medium">Account role
        <select aria-label={"Role for " + person.name} value={nextRole} onChange={event => setNextRole(event.target.value)}
          disabled={!canChangeRole} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm">
          <option value="employee">User</option>
          <option value="store">Storekeeper</option>
          <option value="owner">Store owner</option>
          <option value="admin">Administrator</option>
        </select>
      </label>
      <p className="text-xs text-muted-foreground">Role changes sign this user out. A store owner can review asset approvals.</p>
      <Button size="sm" variant="outline" disabled={busy || !canChangeRole || nextRole === role} onClick={async () => {
        setBusy(true);
        try {
          await api("/accounts/" + person.id + "/role", {role: nextRole});
          await onRolesChanged();
          await refreshRegister(true);
          toast.success("Role updated");
        } catch (error) { toast.error((error as Error).message); }
        finally { setBusy(false); }
      }}>Save role</Button>
    </div>}
  </div>;
}

function PersonDialog({
  person,
  open,
  onClose,
}: {
  person: Person | null;
  open: boolean;
  onClose: () => void;
}) {
  const addPerson = useRegister((s) => s.addPerson);
  const updatePerson = useRegister((s) => s.updatePerson);
  const [busy, setBusy] = useState(false);
  const [personnelNo, setPersonnelNo] = useState("");
  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("");
  const [section, setSection] = useState("Projects");
  const [room,setRoom]=useState("");
  const [directory, setDirectory] = useState<Partial<Person>>({});
  const contactFields = [['roomName','Room name'],['sailPersonnelNo','SAIL PL no.'],['mobile','Mobile no.'],['email','Email'],['address','Residential address'],['officeIntercom','I/C (O)'],['residenceIntercom','I/C (R)'],['officeBsnl','BSNL (O)'],['residenceBsnl','BSNL (R)']] as const;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto"
        onOpenAutoFocus={() => {
          setPersonnelNo(person?.personnelNo ?? "");
          setName(person?.name ?? "");
          setDesignation(person?.designation ?? "");
          setSection(person?.section ?? "Projects");
          setRoom(person?.room ?? "");
          setDirectory(Object.fromEntries(contactFields.map(([key])=>[key,person?.[key]||''])));
        }}
      >
        <DialogHeader>
          <DialogTitle>{person ? "Edit user" : "Add user"}</DialogTitle>
          <DialogDescription>Used on issue slips and as the holder of assets.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="RSP PL number (login)" htmlFor="pe-no">
            <Input
              id="pe-no"
              value={personnelNo}
              onChange={(e) => setPersonnelNo(e.target.value)}
              placeholder="104821"
            />
          </Field>
          <Field label="Name" htmlFor="pe-name">
            <Input id="pe-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Designation" htmlFor="pe-des">
            <CatalogSelect label="Designation" kind="designations" value={designation} onChange={setDesignation}/>
          </Field>
          <Field label="Room number"><CatalogSelect label="Room no." kind="rooms" value={room} onChange={setRoom}/></Field>
          {contactFields.map(([key,label])=><Field key={key} label={label}><Input aria-label={label} value={directory[key]||''} onChange={event=>setDirectory(current=>({...current,[key]:event.target.value}))}/></Field>)}
          <Field label="Section" htmlFor="pe-sec">
            <CatalogSelect label="Section" kind="sections" value={section} onChange={setSection}/>
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={busy} variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              if (!name.trim()) {
                toast.error("Name is required");
                return;
              }
              if (!personnelNo.trim()) {
                toast.error("Personnel number is required");
                return;
              }
              if (person && !confirmRoomChange(person, room)) return;
              setBusy(true);
              try {
                if (person) {
                  await updatePerson(person.id, {
                    ...directory,
                    personnelNo: personnelNo.trim(),
                    name: name.trim(),
                    designation: designation.trim(),
                    section: section.trim(),
                    room:room.trim(),
                  });
                  toast.success("Person updated");
                } else {
                  await addPerson({
                    ...directory,
                    personnelNo: personnelNo.trim(),
                    name: name.trim(),
                    designation: designation.trim() || "Staff",
                    section: section.trim() || "Projects",
                    room:room.trim(),
                    status: "active",
                  });
                  toast.success("Person added");
                }
                onClose();
              } catch (error) { toast.error((error as Error).message); }
              finally { setBusy(false); }
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RetireDialog({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const allAssets = useRegister((s) => s.assets);
  const allPeople = useRegister((s) => s.people);
  const updatePerson = useRegister((s) => s.updatePerson);
  const transferAsset = useRegister((s) => s.transferAsset);
  const retirePerson = useRegister(s=>s.retirePerson);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const assets = allAssets.filter((a) => a.holderId === person?.id);
  const people = allPeople.filter((p) => p.status === "active" && p.id !== person?.id);

  return (
    <Dialog open={Boolean(person)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        className="max-w-lg"
        onOpenAutoFocus={() => {
          const next: Record<string, string> = {};
          for (const a of assets) next[a.id] = "store";
          setTargets(next);
        }}
      >
        <DialogHeader>
          <DialogTitle>Retire {person?.name}</DialogTitle>
          <DialogDescription>
            Mark them retired and move each machine they hold — to store, or to a colleague.
          </DialogDescription>
        </DialogHeader>
        {assets.length === 0 ? (
          <p className="text-sm text-muted-foreground">No assets are currently with this person.</p>
        ) : (
          <ul className="space-y-3">
            {assets.map((asset) => (
              <li key={asset.id} className="grid gap-2 sm:grid-cols-[1fr_12rem] sm:items-center">
                <div>
                  <p className="font-mono text-sm font-medium">{asset.assetNo}</p>
                  <p className="text-xs text-muted-foreground">
                    {asset.kind} · {asset.make} {asset.model}
                  </p>
                </div>
                <Select
                  value={targets[asset.id] ?? "store"}
                  onValueChange={(v) => setTargets((t) => ({ ...t, [asset.id]: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="store">Return to store</SelectItem>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              if (!person) return;
              await retirePerson(person.id, targets);
              toast.success(`${person.name} marked retired`);
              onClose();
            }}
          >
            Confirm retirement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
