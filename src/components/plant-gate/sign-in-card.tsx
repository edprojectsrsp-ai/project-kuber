import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";

export type SignInCardProps = {
  recovering: boolean;
  sent: boolean;
  error: string;
  busy: boolean;
  username: string;
  password: string;
  tagline?: string;
  onUsername: (value: string) => void;
  onPassword: (value: string) => void;
  onToggleRecover: () => void;
  onSubmit: (event: FormEvent) => void;
};

function Mark() {
  return (
    <svg className="rsp-mark" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="rsp-mark-steel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2b5ea8" />
          <stop offset="1" stopColor="#0f2c57" />
        </linearGradient>
        <linearGradient id="rsp-mark-melt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd08a" />
          <stop offset="1" stopColor="#f0702a" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#rsp-mark-steel)" />
      <path d="M15 12h5v10.5L29.5 12H36L26 23l11 13h-6.6L20 24v12h-5z" fill="#eef3fb" />
      <path d="M11 39h26" stroke="url(#rsp-mark-melt)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// The sign-in form shared by the plant skyline and process-flow gates.
export function SignInCard(props: SignInCardProps) {
  const [shown, setShown] = useState(false);
  return (
    <form className="rsp-card" onSubmit={props.onSubmit} aria-busy={props.busy}>
      <div className="rsp-head">
        <Mark />
        <div>
          <h1 className="rsp-word">Kuber</h1>
          <p className="rsp-sub">Store &amp; Asset Management</p>
        </div>
      </div>
      {props.tagline ? <p className="rsp-tagline">{props.tagline}</p> : null}

      <div className="rsp-title">
        <h2>{props.recovering ? "Reset your password" : "Sign in"}</h2>
        <p>
          {props.recovering
            ? "Enter your personnel number. The administrator will see your request."
            : "Use your personnel number. Storekeepers, staff and administrators all sign in here."}
        </p>
      </div>

      <label className="rsp-field">
        <span>Personnel number</span>
        <div className="rsp-input">
          <UserRound aria-hidden="true" />
          <input
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="text"
            placeholder="e.g. 104821"
            value={props.username}
            onChange={(event) => props.onUsername(event.target.value)}
            required
            autoFocus
          />
        </div>
      </label>

      {!props.recovering ? (
        <label className="rsp-field">
          <span>Password</span>
          <div className="rsp-input">
            <LockKeyhole aria-hidden="true" />
            <input
              type={shown ? "text" : "password"}
              autoComplete="current-password"
              value={props.password}
              onChange={(event) => props.onPassword(event.target.value)}
              required
            />
            <button
              type="button"
              className="rsp-eye"
              onClick={() => setShown((value) => !value)}
              aria-label={shown ? "Hide password" : "Show password"}
              aria-pressed={shown}
            >
              {shown ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </label>
      ) : null}

      {props.sent ? (
        <p className="rsp-note" role="status">
          If your account exists, the administrator can now see your reset request. Contact them to receive a temporary
          password.
        </p>
      ) : null}
      {props.error ? (
        <p className="rsp-error" role="alert">
          {props.error}
        </p>
      ) : null}

      <button type="submit" className="rsp-submit" disabled={props.busy}>
        <span>{props.busy ? "Please wait…" : props.recovering ? "Request password reset" : "Sign in"}</span>
        {!props.busy ? <ArrowRight aria-hidden="true" /> : null}
      </button>

      <button type="button" className="rsp-quiet" onClick={props.onToggleRecover}>
        {props.recovering ? (
          "Back to sign in"
        ) : (
          <>
            <KeyRound aria-hidden="true" />
            Forgot password?
          </>
        )}
      </button>

      {import.meta.env.DEV ? (
        <p className="rsp-demo">Dev only · 103900 store · 104821 staff · admin · password Kuber@2026</p>
      ) : null}
    </form>
  );
}
