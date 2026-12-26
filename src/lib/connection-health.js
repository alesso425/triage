const CONNECTION_STATUSES = new Set([
  "not_connected",
  "connected",
  "reconnect_required",
  "permissions_required",
  "temporarily_unavailable",
]);

export function connectionStatusFromError(error) {
  if (CONNECTION_STATUSES.has(error?.connectionStatus)) return error.connectionStatus;
  if (String(error?.code || "").toLowerCase() === "invalid_grant" || Number(error?.status) === 401) {
    return "reconnect_required";
  }
  if (/(authentication\s*failed|authenticationfailed|invalid credentials|invalid password|login failed)/i.test(error?.message || "")) {
    return "reconnect_required";
  }
  return "temporarily_unavailable";
}

export function calendarConnectionStatus({ connected, permissionsRequired = false, error } = {}) {
  if (!connected) return "not_connected";
  if (error) return connectionStatusFromError(error);
  return permissionsRequired ? "permissions_required" : "connected";
}