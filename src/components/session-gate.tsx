import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { FlowScreen, type GatePhase, type GatePortal } from "@/components/gate/flow-screen";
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
    if (!user || user.mustChange) return;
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
  }, [user?.personId, user?.mustChange]);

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
        await api("/password-help", { personnelNo: username });
        setSent(true);
      } else {
        const response = await api("/login", { personnelNo: username, password });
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

  const gate = (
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

  if (user?.mustChange) return <ResetPasswordGate onDone={() => setUser(null)} />;
  return (
    <>
      {user && ready ? children : null}
      {showGate ? gate : null}

    </>
  );
}

function ResetPasswordGate({onDone}:{onDone:()=>void}) {
  const [next,setNext]=useState(''), [confirm,setConfirm]=useState(''), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  return <main className="flex min-h-dvh items-center justify-center bg-background p-4"><form className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 shadow-sm" onSubmit={async e=>{e.preventDefault();if(next!==confirm){setError('Passwords do not match.');return}setBusy(true);setError('');try{await api('/password',{old:'111111',password:next});onDone()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}><h1 className="text-xl font-semibold">Choose a new password</h1><p className="text-sm text-muted-foreground">Your administrator reset your password. Create a new one before continuing.</p><label className="block text-sm">New password<input type="password" autoComplete="new-password" minLength={10} maxLength={128} required value={next} onChange={e=>setNext(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3"/></label><label className="block text-sm">Confirm new password<input type="password" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3"/></label>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<button disabled={busy} className="w-full rounded-lg bg-primary p-3 font-medium text-primary-foreground">{busy?'Saving…':'Change password and sign in again'}</button><button type="button" className="w-full text-sm text-muted-foreground" onClick={async()=>{await api('/logout',{});onDone()}}>Sign out</button></form></main>;
}
