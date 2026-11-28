import "@fontsource/fraunces/latin-500.css";
import "@fontsource/fraunces/latin-600-italic.css";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointer } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PortalId, ShotId } from "./frame";
import type { DawnAnchors, StoreDawn } from "./dawn-scene";
import "./gate.css";

export type GatePortal = PortalId;
export type GatePhase = "opening" | "welcome" | "login";

const NAMES: Record<GatePortal, string> = {
  store: "Storekeeper",
  employee: "User",
  admin: "Administrator",
};

type GateScreenProps = {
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

export function GateScreen(props: GateScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<StoreDawn | null>(null);
  const motionRef = useRef(!props.reduced);
  const pickRef = useRef(props.onSelect);
  const anchorRefs = useRef<DawnAnchors>({});
  const [live, setLive] = useState(false);
  const [hover, setHover] = useState<GatePortal | null>(null);
  motionRef.current = !props.reduced;
  pickRef.current = props.onSelect;

  const shot: ShotId = props.phase !== "welcome" && props.portal ? props.portal : "wide";
  const highlight = props.phase === "welcome" ? hover : props.portal;

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content");
    meta?.setAttribute("content", "#100c09");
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
    let dawn: StoreDawn | null = null;
    void document.fonts.load("italic 600 72px Fraunces").catch(() => undefined);
    void import("./dawn-scene").then(({ StoreDawn: Dawn }) => {
      if (dead) return;
      try {
        dawn = new Dawn(canvas, {
          motion: () => motionRef.current,
          onReady: () => {
            if (!dead) setLive(true);
          },
          onPick: (portal) => pickRef.current(portal),
        });
        const rect = canvas.getBoundingClientRect();
        dawn.resize(rect.width, rect.height);
        dawn.setAnchors(anchorRefs.current);
        sceneRef.current = dawn;
      } catch (error) {
        console.warn("Kuber gate scene unavailable", error);
      }
    });
    return () => {
      dead = true;
      dawn?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setShot(shot);
    scene.setHighlight(highlight);
    scene.setAnchors(anchorRefs.current);
  }, [shot, highlight, live]);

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

  function pointerNdc(event: ReactPointer<HTMLDivElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((event.clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  function onPointerMove(event: ReactPointer<HTMLDivElement>) {
    const point = pointerNdc(event);
    if (!point || !sceneRef.current) return;
    const onControl = (event.target as HTMLElement).closest("button, a, input, label, form");
    if (onControl) sceneRef.current.setHighlight(highlight);
    sceneRef.current.setPointer(onControl ? point.x * 0.2 : point.x, point.y);
  }

  function onClick(event: React.MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button, a, input, label, form")) return;
    const point = pointerNdc(event as unknown as ReactPointer<HTMLDivElement>);
    if (!point) return;
    const portal = sceneRef.current?.pick(point.x, point.y);
    if (portal && props.phase === "welcome") props.onSelect(portal);
  }

  const kind = props.portal ?? "employee";

  return (
    <div
      ref={rootRef}
      className={cn("kuber-gate", live && "is-live", !props.reduced && "has-motion", props.exiting && "is-opening")}
      onPointerMove={onPointerMove}
      onClick={onClick}
    >
      <div className="kuber-sky" />
      <div className="kuber-glow" />
      <canvas ref={canvasRef} className="kuber-canvas" aria-hidden="true" />
      <div className="kuber-vignette" />
      <svg className="kuber-grain" aria-hidden="true">
        <filter id="kuber-noise">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#kuber-noise)" />
      </svg>
      <header className="kuber-brand">
        <Mark />
        <h1 className="kuber-word">Kuber</h1>
        <p className="kuber-kicker">Projects Department</p>
        <p className="kuber-lede">Store &amp; Asset Management · Rourkela Steel Plant</p>
      </header>
      {(["store", "employee", "admin"] as const).map((id) => (
        <div
          key={id}
          className="kuber-anchor"
          ref={(node) => {
            anchorRefs.current[id] = node;
          }}
          aria-hidden="true"
        >
          <i />
          <span>{NAMES[id]}</span>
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
