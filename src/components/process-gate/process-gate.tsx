import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointer } from "react";
import { cn } from "@/lib/utils";
import { SignInCard } from "@/components/plant-gate/sign-in-card";
import "@/components/plant-gate/plant.css";
import type { ProcessScene } from "./process-scene";
import { STAGES } from "./stages";
import "./process.css";

export type ProcessPhase = "opening" | "login";

const INTRO_KEY = "kuber.gate.process-intro";
const TAGLINE = "Every asset accounted for. Every material tracked.";
const STACKED = "(max-width: 1023px)";

type ProcessGateProps = {
  phase: ProcessPhase;
  exiting: boolean;
  recovering: boolean;
  sent: boolean;
  error: string;
  busy: boolean;
  username: string;
  password: string;
  reduced: boolean;
  showRetry: boolean;
  status: string;
  onUsername: (value: string) => void;
  onPassword: (value: string) => void;
  onToggleRecover: () => void;
  onSubmit: (event: FormEvent) => void;
  onRetry: () => void;
};

let introDecision: boolean | undefined;

// Decided once per page load, so effects that run twice still agree.
function firstVisit() {
  if (introDecision !== undefined) return introDecision;
  introDecision = true;
  try {
    if (localStorage.getItem(INTRO_KEY)) introDecision = false;
    else localStorage.setItem(INTRO_KEY, "1");
  } catch {
    // Storage can be blocked; the intro then simply plays.
  }
  return introDecision;
}

// The camera looks at the open area beside the sign-in card on wide screens.
function layout(width: number) {
  const stacked = window.matchMedia(STACKED).matches;
  return { stacked, focus: stacked ? 0.5 : Math.max(0.3, (width - 520) / 2 / width) };
}

export function ProcessGate(props: ProcessGateProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ProcessScene | null>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef(!props.reduced);
  const [live, setLive] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [stage, setStage] = useState(0);
  motionRef.current = !props.reduced;

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content");
    meta?.setAttribute("content", "#050c18");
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
    let scene: ProcessScene | null = null;
    const intro = firstVisit();
    const timer = window.setTimeout(() => setReveal(true), intro && motionRef.current ? 1500 : 0);
    void import("./process-scene").then(({ ProcessScene: Scene }) => {
      if (dead) return;
      try {
        scene = new Scene(canvas, { motion: () => motionRef.current, intro, onStage: setStage });
        const rect = canvas.getBoundingClientRect();
        const { stacked, focus } = layout(rect.width);
        scene.resize(rect.width, rect.height, focus, stacked);
        sceneRef.current = scene;
        setLive(true);
      } catch (error) {
        console.warn("Kuber process scene unavailable", error);
      }
    });
    return () => {
      dead = true;
      window.clearTimeout(timer);
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(() => {
      const rect = root.getBoundingClientRect();
      const { stacked, focus } = layout(rect.width);
      sceneRef.current?.resize(rect.width, rect.height, focus, stacked);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (props.exiting) sceneRef.current?.flare();
  }, [props.exiting]);

  function onPointerMove(event: ReactPointer<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || props.reduced) return;
    const x = (event.clientX / window.innerWidth) * 2 - 1;
    const y = (event.clientY / window.innerHeight) * 2 - 1;
    sceneRef.current?.setPointer(x);
    tiltRef.current?.style.setProperty("--tilt-x", `${(-y * 4).toFixed(2)}deg`);
    tiltRef.current?.style.setProperty("--tilt-y", `${(x * 6).toFixed(2)}deg`);
  }

  const current = STAGES[stage];

  return (
    <div
      ref={rootRef}
      className={cn("rsp-gate rsp-proc", live && "is-live", !props.reduced && "has-motion", props.exiting && "is-leaving")}
      onPointerMove={onPointerMove}
    >
      <canvas ref={canvasRef} className="rsp-canvas" aria-hidden="true" />
      <div className="rsp-shade proc-shade" aria-hidden="true" />

      <header className="rsp-bar">
        <div className="rsp-plant">
          <strong>Rourkela Steel Plant</strong>
          <span lang="hi">राउरकेला इस्पात संयंत्र</span>
        </div>
        <div className="rsp-dept">
          <span>Projects Department</span>
        </div>
      </header>

      <div className="proc-body">
        <section className="proc-story" aria-label="From ore to coil: the Rourkela Steel Plant route">
          <div className="proc-caption" key={stage} aria-live="polite">
            <p className="proc-step">
              Stage {String(stage + 1).padStart(2, "0")} <span>/ {String(STAGES.length).padStart(2, "0")}</span>
            </p>
            <h2>{current.title}</h2>
            <p className="proc-detail">{current.detail}</p>
          </div>
          <ol className="proc-rail">
            {STAGES.map((item, index) => (
              <li key={item.short}>
                <button
                  type="button"
                  className={cn(index === stage && "is-current", index < stage && "is-done")}
                  onClick={() => sceneRef.current?.jump(index)}
                  aria-current={index === stage ? "step" : undefined}
                >
                  <i aria-hidden="true" />
                  <span>{item.short}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <main className={cn("rsp-stage proc-side", (reveal || props.reduced) && "is-revealed")}>
          {props.phase === "opening" ? (
            <div className="rsp-opening">
              <p className={cn("rsp-status", props.showRetry && "is-alert")} role="status">
                {props.status}
              </p>
              {props.showRetry ? (
                <button type="button" className="rsp-retry" onClick={props.onRetry}>
                  Retry
                </button>
              ) : null}
            </div>
          ) : (
            <div className="rsp-tilt" ref={tiltRef}>
              <SignInCard {...props} tagline={TAGLINE} />
            </div>
          )}
        </main>
      </div>

      <footer className="rsp-foot">SAIL · Rourkela, Odisha · Projects Department</footer>
    </div>
  );
}
