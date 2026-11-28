import "@fontsource/fraunces/latin-500.css";
import "@fontsource/fraunces/latin-600-italic.css";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointer } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { GatePhase, GatePortal } from "./gate-screen";
import type { BeatId, StationId } from "./flow-frame";
import type { FlowAnchors, FlowScene } from "./flow-scene";
import "./gate.css";
import "./flow.css";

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
  const sceneRef = useRef<FlowScene | null>(null);
  const motionRef = useRef(!props.reduced);
  const anchorRefs = useRef<FlowAnchors>({});
  const [live, setLive] = useState(false);
  const [, setHover] = useState<GatePortal | null>(null);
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
    let scene: FlowScene | null = null;
    void import("./flow-scene").then(({ FlowScene: Scene }) => {
      if (dead) return;
      try {
        scene = new Scene(canvas, {
          motion: () => motionRef.current,
          onReady: () => {
            if (!dead) setLive(true);
          },
          onBeat: (next) => {
            if (!dead) setBeat(next);
          },
        });
        const rect = canvas.getBoundingClientRect();
        scene.resize(rect.width, rect.height);
        scene.setAnchors(anchorRefs.current);
        sceneRef.current = scene;
      } catch (error) {
        console.warn("Kuber plant line unavailable", error);
      }
    });
    return () => {
      dead = true;
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setAnchors(anchorRefs.current);
  }, [live]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(() => {
      const rect = root.getBoundingClientRect();
      sceneRef.current?.resize(rect.width, rect.height);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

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
      <canvas ref={canvasRef} className="kuber-canvas" aria-hidden="true" />
      <div className="kuber-vignette" />
      <header className="kuber-brand">
        <Mark />
        <h1 className="kuber-word">Kuber</h1>
        <p className="kuber-kicker">Projects Department</p>
        <p className="kuber-lede">Store &amp; Asset Management · Rourkela Steel Plant</p>
      </header>
      <p className="flow-caption" role="status">
        {BEAT_COPY[beat]}
      </p>
      {(Object.keys(LABELS) as StationId[]).map((id) => (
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
                Choose another role
              </button>
              <p className="kuber-sheet-kicker">{NAMES[kind]}</p>
              <h2>{props.recovering ? "Forgot password" : `${NAMES[kind]} login`}</h2>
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
                    placeholder={kind === "admin" ? "Administrator username" : "Personnel number"}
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
                <p className="kuber-demo">
                  Demo username: {kind === "admin" ? "admin" : kind === "store" ? "103900" : "104821"}
                  <br />
                  Initial password: Kuber@2026
                </p>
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
