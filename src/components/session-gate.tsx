import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { FlowScreen } from "@/components/gate/flow-screen";
import { GateScreen, type GatePhase, type GatePortal } from "@/components/gate/gate-screen";
import { readGateLook, storeGateLook, type GateLook } from "@/components/gate/gate-look";
import { PlantGate } from "@/components/plant-gate/plant-gate";
import { ProcessGate } from "@/components/process-gate/process-gate";
import { api, useSession } from "@/lib/session";
import { refreshRegister } from "@/lib/store/use-register";
import "./gate/flow.css";

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeMotion(onChange: () => void) {
  const media = window.matchMedia(MOTION_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function motionSnapshot() {
  return window.matchMedia(MOTION_QUERY).matches;
}

function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
}

export function SessionGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const user = useSession((s) => s.user);
  const setUser = useSession((s) => s.setUser);
  const reduced = useReducedMotion();
  const [portal, setPortal] = useState<GatePortal | null>(null);
  const [checking, setChecking] = useState(true);
  const [ready, setReady] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [departed, setDeparted] = useState(false);
  const [look, setLook] = useState<GateLook>(readGateLook);

  function chooseLook(next: GateLook) {
    storeGateLook(next);
    setLook(next);
  }

  useEffect(() => {
    let active = true;
    api("/me")
      .then((response) => {
        if (active) setUser(response.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [setUser]);

  useEffect(() => {
    setReady(false);
    if (!user) return;
    let active = true;
    const load = () =>
      refreshRegister()
        .then(() => {
          if (active) {
            setReady(true);
            setError("");
          }
        })
        .catch((reason) => {
          if (active) setError(reason.message);
        });
    void load();
    const timer = setInterval(load, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user?.personId]);

  useEffect(() => {
    if (!(user && ready) || reduced) return;
    const timer = window.setTimeout(() => setDeparted(true), 780);
    return () => window.clearTimeout(timer);
  }, [user, ready, reduced]);

  function select(choice: GatePortal | null) {
    setPortal(choice);
    setUsername("");
    setPassword("");
    setError("");
    setRecovering(false);
    setSent(false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (recovering) {
        await api("/password-help", { personnelNo: username, portal: portal ?? undefined });
        setSent(true);
      } else {
        const response = await api("/login", { personnelNo: username, password, portal: portal ?? undefined });
        setUser(response.user);
        void navigate({ to: "/" });
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const phase: GatePhase = checking || (user && !ready) ? "opening" : portal ? "login" : "welcome";
  const showGate = !(user && ready && (reduced || departed));
  const status = checking ? "Opening Kuber…" : error || "Loading your workspace…";
  const onToggleRecover = () => {
    setRecovering((value) => !value);
    setSent(false);
    setError("");
  };
  const onRetry = () => {
    refreshRegister()
      .then(() => setReady(true))
      .catch((reason) => setError(reason.message));
  };

  const SceneGate = look === "process" ? ProcessGate : PlantGate;
  const gate =
    look === "plant" || look === "process" ? (
      <SceneGate
        phase={checking || user ? "opening" : "login"}
        exiting={Boolean(user && ready && !reduced)}
        recovering={recovering}
        sent={sent}
        error={user ? "" : error}
        busy={busy}
        username={username}
        password={password}
        reduced={reduced}
        showRetry={Boolean(user && !ready && error)}
        status={status}
        onUsername={setUsername}
        onPassword={setPassword}
        onToggleRecover={onToggleRecover}
        onSubmit={onSubmit}
        onRetry={onRetry}
      />
    ) : look === "counter" ? (
      <GateScreen
        phase={phase}
        exiting={Boolean(user && ready && !reduced)}
        portal={portal}
        recovering={recovering}
        sent={sent}
        error={error}
        busy={busy}
        username={username}
        password={password}
        reduced={reduced}
        showRetry={Boolean(user && !ready && error)}
        status={status}
        onSelect={select}
        onUsername={setUsername}
        onPassword={setPassword}
        onToggleRecover={onToggleRecover}
        onSubmit={onSubmit}
        onRetry={onRetry}
      />
    ) : (
      <FlowScreen
        phase={phase}
        exiting={Boolean(user && ready && !reduced)}
        portal={portal}
        recovering={recovering}
        sent={sent}
        error={error}
        busy={busy}
        username={username}
        password={password}
        reduced={reduced}
        showRetry={Boolean(user && !ready && error)}
        status={status}
        onSelect={select}
        onUsername={setUsername}
        onPassword={setPassword}
        onToggleRecover={onToggleRecover}
        onSubmit={onSubmit}
        onRetry={onRetry}
      />
    );

  return (
    <>
      {user && ready ? children : null}
      {showGate ? gate : null}
      {showGate ? (
        <nav className="gate-switch" aria-label="Sign-in scene">
          <button type="button" aria-pressed={look === "flow"} onClick={() => chooseLook("flow")}>
            Plant line
          </button>
          <button type="button" aria-pressed={look === "process"} onClick={() => chooseLook("process")}>
            Process tour
          </button>
          <button type="button" aria-pressed={look === "counter"} onClick={() => chooseLook("counter")}>
            Counter
          </button>
        </nav>
      ) : null}
    </>
  );
}
