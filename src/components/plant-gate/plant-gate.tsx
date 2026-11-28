import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointer } from "react";
import { cn } from "@/lib/utils";
import type { PlantScene } from "./plant-scene";
import { SignInCard } from "./sign-in-card";
import "./plant.css";

export type PlantPhase = "opening" | "login";

const INTRO_KEY = "kuber.gate.intro";

type PlantGateProps = {
  phase: PlantPhase;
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

export function PlantGate(props: PlantGateProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<PlantScene | null>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef(!props.reduced);
  const [live, setLive] = useState(false);
  const [reveal, setReveal] = useState(false);
  motionRef.current = !props.reduced;

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content");
    meta?.setAttribute("content", "#060d1a");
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
    let scene: PlantScene | null = null;
    const intro = firstVisit();
    const timer = window.setTimeout(() => setReveal(true), intro && motionRef.current ? 1400 : 0);
    void import("./plant-scene").then(({ PlantScene: Scene }) => {
      if (dead) return;
      try {
        scene = new Scene(canvas, { motion: () => motionRef.current, intro });
        const rect = canvas.getBoundingClientRect();
        scene.resize(rect.width, rect.height);
        sceneRef.current = scene;
        setLive(true);
      } catch (error) {
        console.warn("Kuber plant scene unavailable", error);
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
      sceneRef.current?.resize(rect.width, rect.height);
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

  return (
    <div
      ref={rootRef}
      className={cn("rsp-gate", live && "is-live", !props.reduced && "has-motion", props.exiting && "is-leaving")}
      onPointerMove={onPointerMove}
    >
      <canvas ref={canvasRef} className="rsp-canvas" aria-hidden="true" />
      <div className="rsp-shade" aria-hidden="true" />

      <header className="rsp-bar">
        <div className="rsp-plant">
          <strong>Rourkela Steel Plant</strong>
          <span lang="hi">राउरकेला इस्पात संयंत्र</span>
        </div>
        <div className="rsp-dept">
          <span>Projects Department</span>
        </div>
      </header>

      <main className={cn("rsp-stage", (reveal || props.reduced) && "is-revealed")}>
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
          <SignInCard {...props} />
          </div>
        )}
      </main>

      <footer className="rsp-foot">SAIL · Rourkela, Odisha · Projects Department</footer>
    </div>
  );
}
