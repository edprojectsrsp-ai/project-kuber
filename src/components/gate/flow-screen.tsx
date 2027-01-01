import "@fontsource/fraunces/latin-500.css";
import "@fontsource/fraunces/latin-600-italic.css";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointer } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
export type GatePortal = "store" | "employee" | "admin";
export type GatePhase = "opening" | "welcome" | "login";
import type { BeatId, StationId } from "./flow-frame";
import type { FlowAnchors, FlowScene } from "./flow-scene";
import type { StoreDawn } from "./dawn-scene";
import type { ProcessScene } from "../process-gate/process-scene";
import { STAGES } from "../process-gate/stages";
import "./gate.css";
import "./flow.css";

const LOOKS = { flow: "Plant Line", process: "Process Tour", counter: "Counter" };
type GateLook = keyof typeof LOOKS;
const LOOK_KEY = "kuber-gate-look";

function readGateLook(): GateLook {
  const query = new URLSearchParams(window.location.search).get("gate");
  if (query === "dawn" || query === "counter") return "counter";
  if (query === "process" || query === "flow") return query;
  try {
    const saved = localStorage.getItem(LOOK_KEY);
    if (saved === "counter" || saved === "process") return saved;
  } catch {
    // Storage is optional.
  }
  return "flow";
}

const NAMES: Record<GatePortal, string> = {
  store: "Storekeeper",
  employee: "User",
  admin: "Administrator",
};

const LABELS: Record<StationId, string> = {
  raw: "Raw material",
  furnace: "Blast furnace",
  sms: "SMS-2",
  slab: "Slab cutting",
  plate: "Plate mill",
  strip: "Hot strip mill",
};

const BEAT_COPY: Record<BeatId, string> = {
  raw: "Raw material",
  furnace: "Blast furnace",
  sms: "SMS-2",
  slab: "Slab cutting",
  mills: "Plate mill and hot strip mill",
  wide: "Raw material to the finishing mills",
};

type FlowScreenProps = {
  phase: GatePhase;
  exiting: boolean;
  portal: GatePortal | null;
  recovering: boolean;
  sent: boolean;
  error: string;
  busy: boolean;
  username: string;
  password: string;
  reduced: boolean;
  showRetry: boolean;
  status: string;
  onSelect: (portal: GatePortal | null) => void;
  onUsername: (value: string) => void;
  onPassword: (value: string) => void;
  onToggleRecover: () => void;
  onSubmit: (event: FormEvent) => void;
  onRetry: () => void;
};

function Mark() {
  return (
    <svg className="kuber-mark" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#c4a574" />
      <rect x="5" y="5" width="30" height="30" rx="8" fill="#1c1915" />
      <circle cx="20" cy="16" r="4" fill="#e0c48a" />
      <path d="M18.2 19.4h3.6L20.6 26h-1.2z" fill="#e0c48a" />
    </svg>
  );
}

export function FlowScreen(props: FlowScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<FlowScene | StoreDawn | ProcessScene | null>(null);
  const [look, setLook] = useState<GateLook>(readGateLook);
  const [stage, setStage] = useState(0);
  const motionRef = useRef(!props.reduced);
  const anchorRefs = useRef<FlowAnchors>({});
  const [live, setLive] = useState(false);
  const [hover, setHover] = useState<GatePortal | null>(null);
  const [beat, setBeat] = useState<BeatId>(props.reduced ? "wide" : "raw");
  motionRef.current = !props.reduced;

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content");
    meta?.setAttribute("content", "#14110e");
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      if (previous) meta?.setAttribute("content", previous);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dead = false;
    const motion = () => motionRef.current;
    const onReady = () => {
      if (!dead) setLive(true);
    };
    function resize() {
      const scene = sceneRef.current;
      const root = rootRef.current;
      if (!scene || !root) return;
      const { width, height } = root.getBoundingClientRect();
      if ("jump" in scene) {
        const stacked = width < 1024;
        scene.resize(width, height, stacked ? 0.5 : Math.max(0.3, (width - 520) / (2 * width)), stacked);
      } else {
        scene.resize(width, height);
      }
    }

    async function start(target: HTMLCanvasElement) {
      if (look === "process") {
        const { ProcessScene } = await import("../process-gate/process-scene");
        if (dead) return;
        sceneRef.current = new ProcessScene(target, { motion, intro: false, onStage: setStage });
      } else if (look === "counter") {
        const { StoreDawn } = await import("./dawn-scene");
        if (dead) return;
        sceneRef.current = new StoreDawn(target, { motion, onReady });
      } else {
        const { FlowScene } = await import("./flow-scene");
        if (dead) return;
        const scene = new FlowScene(target, { motion, onReady, onBeat: setBeat });
        scene.setAnchors(anchorRefs.current);
        sceneRef.current = scene;
      }
      resize();
      if (look === "process") onReady();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    void start(canvas).catch((error) => console.warn("Kuber animation unavailable", error));
    return () => {
      dead = true;
      observer.disconnect();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [look]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (scene && "setShot" in scene) {
      scene.setShot(props.portal ?? "wide");
      scene.setHighlight(props.portal ?? hover);
    }
  }, [live, props.portal, hover]);

  function chooseLook(next: GateLook) {
    if (next === look) return;
    setLive(false);
    setLook(next);
    try {
      localStorage.setItem(LOOK_KEY, next);
    } catch {
      // Switching still works when storage is blocked.
    }
    const url = new URL(window.location.href);
    if (url.searchParams.has("gate")) {
      url.searchParams.set("gate", next);
      window.history.replaceState(window.history.state, "", url);
    }
  }

  function onPointerMove(event: ReactPointer<HTMLDivElement>) {
    const canvas = canvasRef.current;
    if (!canvas || !sceneRef.current || props.reduced) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    sceneRef.current.setPointer(x, y);
  }

  const kind = props.portal ?? "employee";
  const active: StationId[] =
    beat === "mills" ? ["plate", "strip"] : beat === "wide" ? [] : [beat];

  return (
    <div
      ref={rootRef}
      className={cn("kuber-gate", "flow-gate", live && "is-live", !props.reduced && "has-motion", props.exiting && "is-opening")}
      onPointerMove={onPointerMove}
    >
      <div className="kuber-sky" />
      <div className="kuber-glow" />
      <canvas key={look} ref={canvasRef} className="kuber-canvas" aria-hidden="true" />
      <div className="kuber-vignette" />
      <header className="kuber-brand">
        <Mark />
        <h1 className="kuber-word">Kuber</h1>
        <p className="kuber-kicker">Projects Department</p>
        <p className="kuber-lede">Store &amp; Asset Management · Rourkela Steel Plant</p>
      </header>
      <div className="gate-switch">
        <select
          aria-label="Animation mode"
          title="Animation mode"
          value={look}
          onChange={(event) => chooseLook(event.target.value as GateLook)}
        >
          {Object.entries(LOOKS).map(([id, label]) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
        {look !== "counter" && (
          <p className="flow-caption" role="status">
            {look === "process" ? STAGES[stage].title : BEAT_COPY[beat]}
          </p>
        )}
      </div>
      {look === "flow" && (Object.keys(LABELS) as StationId[]).map((id) => (
        <div
          key={id}
          className={cn("flow-anchor", active.includes(id) && "is-hot")}
          ref={(node) => {
            anchorRefs.current[id] = node;
          }}
          aria-hidden="true"
        >
          <span>{LABELS[id]}</span>
        </div>
      ))}
      <div className={cn("kuber-foreground", props.phase === "opening" && "is-opening", props.phase === "login" && "is-login")}>
        {props.phase === "opening" ? (
          <div>
            <p className={cn("kuber-status", props.showRetry && "is-alert")} role="status">
              {props.status}
            </p>
            {props.showRetry ? (
              <button type="button" className="kuber-retry" onClick={props.onRetry}>
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {props.phase === "welcome" ? (
          <div className="kuber-dock">
            <p className="kuber-prompt">Choose how you want to sign in.</p>
            <div className="kuber-choices">
              {(["store", "employee"] as const).map((id, index) => (
                <button
                  key={id}
                  type="button"
                  className="kuber-plaque"
                  onClick={() => props.onSelect(id)}
                  onPointerEnter={() => setHover(id)}
                  onPointerLeave={() => setHover((current) => (current === id ? null : current))}
                  onFocus={() => setHover(id)}
                  onBlur={() => setHover((current) => (current === id ? null : current))}
                >
                  <span className="kuber-index">0{index + 1}</span>
                  <strong>{NAMES[id]}</strong>
                  <em>{id === "store" ? "Manage stock and materials" : "Request and receive materials"}</em>
                  <span className="kuber-go">
                    Sign in <ArrowRight />
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="kuber-admin"
              onClick={() => props.onSelect("admin")}
              onPointerEnter={() => setHover("admin")}
              onPointerLeave={() => setHover((current) => (current === "admin" ? null : current))}
              onFocus={() => setHover("admin")}
              onBlur={() => setHover((current) => (current === "admin" ? null : current))}
            >
              <ShieldCheck />
              Administrator sign-in
            </button>
            <p className="kuber-foot">Projects Department · Rourkela Steel Plant</p>
          </div>
        ) : null}

        {props.phase === "login" && props.portal ? (
          <div className="kuber-login-col">
            <form className="kuber-sheet" data-portal={kind} onSubmit={props.onSubmit} aria-busy={props.busy}>
              <button type="button" className="kuber-back" onClick={() => props.onSelect(null)}>
                <ArrowLeft />
                Back to home
              </button>
              <p className="kuber-sheet-kicker">{NAMES[kind]}</p>
              <h2>{props.recovering ? "Forgot password" : "Sign in"}</h2>
              <p className="kuber-sheet-copy">
                {props.recovering ? "Request help from your administrator." : "Welcome back to Kuber."}
              </p>
              <div className="kuber-form">
                <label className="kuber-field">
                  Username
                  <Input
                    className="kuber-input"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Personnel number or username"
                    value={props.username}
                    onChange={(event) => props.onUsername(event.target.value)}
                    required
                    autoFocus
                  />
                </label>
                {!props.recovering ? (
                  <label className="kuber-field">
                    Password
                    <Input
                      className="kuber-input"
                      type="password"
                      autoComplete="current-password"
                      value={props.password}
                      onChange={(event) => props.onPassword(event.target.value)}
                      required
                    />
                  </label>
                ) : null}
                {props.sent ? (
                  <p className="kuber-note" role="status">
                    If your account exists, the administrator can now see your reset request. Contact them to receive a
                    temporary password.
                  </p>
                ) : null}
                {props.recovering && kind === "admin" ? (
                  <p className="kuber-hint">
                    If you cannot access the administrator account, contact the person maintaining this server.
                  </p>
                ) : null}
                {props.error ? (
                  <p className="kuber-error" role="alert">
                    {props.error}
                  </p>
                ) : null}
                <button type="submit" className="kuber-submit" disabled={props.busy}>
                  {props.busy ? "Please wait…" : props.recovering ? "Request password reset" : "Sign in"}
                </button>
                <button type="button" className="kuber-quiet" onClick={props.onToggleRecover}>
                  {props.recovering ? "Back to sign in" : "Forgot password? Contact administrator"}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
