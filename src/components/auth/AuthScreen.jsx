import { useState } from "react";
import NotificationsSettings from "../settings/NotificationsSettings";
import { AuthService } from "../../lib/auth/authService";
import { messageForAuthError, signInWithRetry } from "../../lib/auth/access";

export default function AuthScreen({ finishRecovery }) {
  const [showStatus, setShowStatus] = useState(false);
  const changing = Boolean(finishRecovery);
  const [confirmation, setConfirmation] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [mode, setMode] = useState("signIn");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() => {
    const params = new URLSearchParams(globalThis.location?.hash?.slice(1));
    return params.get("error_code") === "otp_expired"
      ? messageForAuthError({ code: "otp_expired" })
      : "";
  });
  const [success, setSuccess] = useState("");

  const requesting = mode === "reset";
  const isSignUp = mode === "signUp";

  function changeMode(nextMode) {
    setMode(nextMode);
    setPassword("");
    setError("");
    setSuccess("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const cleanEmail = email.trim();
    const cleanDisplayName = displayName.trim();

    if (loading) return;
    if (!changing && !cleanEmail) {
      setError("Ingresa tu correo electrónico.");
      return;
    }

    if ((changing || isSignUp) && password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }

    if (changing && password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    if (isSignUp && !cleanDisplayName) {
      setError("Ingresa tu nombre visible.");
      return;
    }

    setLoading(true);

    try {
      if (changing) {
        const { error } = await AuthService.changePassword(password);
        if (error) throw error;
        finishRecovery();
        return;
      }
      if (requesting) {
        const { error } = await AuthService.requestPasswordReset(cleanEmail);
        if (error) throw error;
        changeMode("signIn");
        setSuccess("Si existe una cuenta con ese correo, recibirás un enlace. Revisa también el correo no deseado.");
        return;
      }
      if (isSignUp) {
        const { data, error: signUpError } = await AuthService.signUp({
          email: cleanEmail,
          password,
          displayName: cleanDisplayName,
        });

        if (signUpError) {
          setError(messageForAuthError(signUpError));
          return;
        }

        setPassword("");
        setSuccess(
          data?.session
            ? "Cuenta creada. Tu sesión ya está activa."
            : "Cuenta creada. Revisa tu correo para confirmar el acceso."
        );
        return;
      }

      const { error: signInError } = await signInWithRetry(
        () => AuthService.signIn({ email: cleanEmail, password }),
        () => setRetrying(true)
      );

      if (signInError) {
        setError(messageForAuthError(signInError));
        return;
      }

      setPassword("");
      setSuccess("Sesión iniciada correctamente.");
    } catch (failure) {
      setError(messageForAuthError(failure));
    } finally {
      setRetrying(false);
      setLoading(false);
    }
  }

  return (
    <section className="auth-screen" aria-labelledby="auth-title">
      <div className="auth-card">
        <header className="auth-card-header">
          <img
            className="auth-brand-logo"
            src="/branding/br-logo-horizontal.png"
            alt="ALUXOR / BosqueReal · Cotizador profesional"
          />
          <h1 id="auth-title">{changing ? "Nueva contraseña" : requesting ? "Recuperar acceso" : "Acceso al workspace"}</h1>
          <p>{changing ? "Elige una contraseña de al menos 8 caracteres." :
            requesting ? "Te enviaremos un enlace para cambiar tu contraseña." :
            "Continúa con tu cuenta para trabajar de forma segura entre dispositivos."}</p>
        </header>

        {!changing && !requesting && (
          <div className="auth-tabs" role="tablist" aria-label="Tipo de acceso">
            <button
              type="button"
              role="tab"
              aria-selected={!isSignUp}
              className={!isSignUp ? "is-active" : ""}
              disabled={loading}
              onClick={() => changeMode("signIn")}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignUp}
              className={isSignUp ? "is-active" : ""}
              disabled={loading}
              onClick={() => changeMode("signUp")}
            >
              Crear cuenta
            </button>
          </div>
        )}
        <form className="auth-form" onSubmit={handleSubmit}>
          {isSignUp && (
            <label className="auth-field" htmlFor="auth-display-name">
              <span>Nombre visible</span>
              <input
                id="auth-display-name"
                name="displayName"
                type="text"
                autoComplete="name"
                value={displayName}
                disabled={loading}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Tu nombre"
                required
              />
            </label>
          )}

          {!changing && (
            <label className="auth-field" htmlFor="auth-email">
              <span>Correo electrónico</span>
              <input
                id="auth-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                disabled={loading}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nombre@empresa.com"
                required
              />
            </label>
          )}
          {!requesting && (
            <label className="auth-field" htmlFor="auth-password">
              <span>Contraseña</span>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={isSignUp || changing ? "new-password" : "current-password"}
                value={password}
                disabled={loading}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isSignUp || changing ? "Mínimo 8 caracteres" : "Tu contraseña"}
                minLength={isSignUp || changing ? 8 : undefined}
                required
              />
            </label>
          )}
          {changing && (
            <label className="auth-field">
              <span>Confirma tu nueva contraseña</span>
              <input type="password" autoComplete="new-password" required disabled={loading}
                value={confirmation} onChange={event => setConfirmation(event.target.value)} />
            </label>
          )}
          <div className="auth-feedback" aria-live="polite">
            {retrying && <p role="status">Conexión interrumpida. Reintentando una vez…</p>}
            {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
            {success && <p className="auth-message auth-message-success">{success}</p>}
          </div>

          <button className="auth-submit" type="submit" disabled={loading}>
            {loading
              ? "Procesando..."
              : changing ? "Guardar contraseña"
              : requesting ? "Enviar enlace"
              : isSignUp
                ? "Crear cuenta"
                : "Iniciar sesión"}
          </button>
          {!isSignUp && (
            <button className="auth-recovery" type="button" disabled={loading}
              onClick={changing ? finishRecovery : () => changeMode(requesting ? "signIn" : "reset")}>
              {changing ? "Continuar sin cambiar" : requesting ? "Volver al inicio de sesión" : "Olvidé mi contraseña"}
            </button>
          )}
        </form>

        <button className="br-availability-toggle" type="button" aria-expanded={showStatus}
          onClick={() => setShowStatus(!showStatus)}>
          {showStatus ? "Ocultar estado del servicio" : "Ver estado del servicio"}
        </button>
        {showStatus && <NotificationsSettings compact />}

        <p className="auth-footnote">
          Tus credenciales se procesan mediante Supabase Auth.
        </p>
      </div>
    </section>
  );
}
