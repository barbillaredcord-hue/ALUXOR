export function isTemporaryFailure(error) {
  const status = Number(error?.status);
  if (status) return status === 408 || status >= 500;
  return error?.name === "AuthRetryableFetchError" ||
    /failed to fetch|load failed|networkerror|network request failed/i.test(error?.message);
}

export function messageForAuthError(error) {
  const message = String(error?.message || "").toLowerCase();
  if (error?.status === 429 || error?.code === "over_email_send_rate_limit") {
    return "Demasiados intentos. Espera unos minutos antes de volver a intentar.";
  }
  if (isTemporaryFailure(error)) {
    return globalThis.navigator?.onLine === false
      ? "Sin conexión a internet. Conéctate y vuelve a intentarlo."
      : "El servicio de acceso no responde. Inténtalo de nuevo en unos minutos.";
  }
  if (error?.code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "El correo o la contraseña son incorrectos.";
  }
  if (error?.code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Confirma tu correo antes de iniciar sesión.";
  }
  if (message.includes("user already registered")) return "Ya existe una cuenta con este correo.";
  if (error?.code === "same_password") return "Elige una contraseña diferente a la anterior.";
  if (error?.code === "otp_expired" || error?.name === "AuthSessionMissingError") {
    return "El enlace venció o ya se utilizó. Solicita uno nuevo.";
  }
  if (message.includes("password")) return "La contraseña no cumple los requisitos de seguridad.";
  return "No fue posible completar el acceso. Inténtalo nuevamente.";
}

export async function signInWithRetry(attempt, onRetry) {
  try {
    const result = await attempt();
    if (!isTemporaryFailure(result.error)) return result;
  } catch (error) {
    if (!isTemporaryFailure(error)) throw error;
  }
  if (globalThis.navigator?.onLine === false) {
    return { error: { name: "AuthRetryableFetchError" } };
  }
  onRetry();
  await new Promise(resolve => setTimeout(resolve, 1500));
  return attempt();
}
