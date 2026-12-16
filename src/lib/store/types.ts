export type PersonStatus = "active" | "retired";
export type AssetStatus = "in-use" | "in-store" | "unallocated" | "condemned" | "deactivated";
export type SlipStatus = "open" | "approved" | "issued" | "closed" | "cancelled";
export type AssetEventType =
  | "created"
  | "assigned"
  | "transferred"
  | "swapped"
  | "returned"
  | "updated"
  | "deactivated"
  | "reactivated"
  | "condemned";

export interface Person {
  id: string;
  personnelNo: string;
  sailPersonnelNo?: string;
  address?: string;
  mobile?: string;
  officeIntercom?: string;
  residenceIntercom?: string;
  officeBsnl?: string;
  residenceBsnl?: string;
  email?: string;
  name: string;
  designation: string;
  section: string;
  room?: string;
  roomName?: string;
  status: PersonStatus;
}

export interface FormField {id:string; entity:"asset"|"inventory"; kind:string; label:string; type:"text"|"number"|"date"; required:boolean; enabled:boolean}
export interface Asset {
  temporaryAssetNo?: boolean;
  id: string;
  customFields?: Record<string,string>;
  assetNo: string;
  kind: string;
  make: string;
  model: string;
  serialNo: string;
  asr?: string;
  installedOn?: string;
  sourceReference?: string;
  acType?: string;
  capacity?: string;
  material?: string;
  holderId: string | null;
  location: string;
  status: AssetStatus;
  notes: string;
  updatedAt: string;
  deactivatedAt?: string;
  deactivationReason?: string;
  deactivatedBy?: string;
}

export interface AssetEvent {
  id: string;
  assetId: string;
  at: string;
  type: AssetEventType;
  fromHolderId: string | null;
  toHolderId: string | null;
  note: string;
}

export interface InventoryItem {
  customFields?: Record<string,string>;
  id: string;
  name: string;
  stockNo?: string;
  category: string;
  make: string;
  unit: string;
  minQty: number;
  icon?: string;
  qty: number;
  sampleBalance?: boolean;
  inactive?: boolean;
  deactivatedAt?: string;
  deactivatedBy?: string;
  reservedQty?: number;
  availableQty?: number;
}

export interface StockMove {
  id: string;
  itemId: string;
  at: string;
  type: "in" | "out";
  qty: number;
  slipId?: string;
  by?: string;
  reference?: string;
  correctionOf?: string;
  correctionTo?: number;
  note: string;
}

export interface SlipLine {
  itemId: string;
  qty: number;
  approvedQty?: number;
  issuedQty?: number;
}

export interface Slip {
  id: string;
  number: string;
  personId: string;
  createdAt: string;
  status: SlipStatus;
  lines: SlipLine[];
  purpose: string;
  issuedAt?: string;
  issuedBy?: string;
  receivedAt?: string;
  receiptProblem?: string;
  approvedAt?: string;
  approvedBy?: string;
  updatedAt?: string;
  approvalNote?: string;
}

export interface Settings {
  officeName: string;
  storekeeper: string;
  storeInchargeId?: string;
  assetApprovalRequired?: boolean;
  stockCorrectionApprovalRequired?: boolean;
}

export interface AssetRequest {
  id: string;
  assetId: string;
  assetLabel: string;
  requesterId: string;
  requesterName: string;
  fromHolderId: string | null;
  fromLocation: string;
  toHolderId: string | null;
  toName: string;
  room: string;
  requestType: string;
  reason: string;
  status: 'saved' | 'requested' | 'pending-approval' | 'approved' | 'rejected' | 'cancelled';
  createdAt: string;
  preparedBy?: string;
  storeNote?: string;
  replacementId?: string;
  replacementLabel?: string;
  reviewNote?: string;
  reviewedAt?: string;
  resolutionNote?: string;
}

export interface StockCorrection { id:string; itemId:string; itemName:string; make:string; unit:string; fromQty:number; targetQty:number; reason:string; requestedBy:string; requestedByName:string; requestedAt:string; status:'pending'|'approved'|'rejected'; }

export interface RegisterData {
  formFields?: FormField[];
  builtinFields?: {entity:'asset'|'inventory';kind:string;key:string;visible:boolean}[];
  people: Person[];
  assets: Asset[];
  events: AssetEvent[];
  items: InventoryItem[];
  archivedItems?: InventoryItem[];
  stockCorrections?: StockCorrection[];
  assetRequests?: AssetRequest[];
  assetRecipients?: Pick<Person, 'id' | 'name' | 'personnelNo' | 'room'>[];
  moves: StockMove[];
  slips: Slip[];
  settings: Settings;
  slipSeq: number;
  catalogs?:Record<string,string[]>;
  audit?: {id:string;status:string;startedAt:string;finishedAt?:string;by:string;baseline:Asset[];results:Record<string,string>;note?:string}|null;
  audits?: unknown[];
}

export const ASSET_KINDS = [
  "CPU",
  "Laptop",
  "Monitor",
  "Air conditioner",
  "Sofa",
  "Chair",
  "Table",
  "Cupboard",
  "Printer",
  "UPS",
  "Scanner",
  "Projector",
  "Network switch",
] as const;

export const ITEM_CATEGORIES = [
  "Stationery",
  "IT consumable",
  "Electrical",
  "Hardware",
  "Housekeeping",
] as const;

export const UNITS = ["nos", "ream", "pkt", "roll", "ltr", "mtr", "set"] as const;
