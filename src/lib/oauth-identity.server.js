async function providerProfile(url, accessToken) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Could not verify the provider account.");
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object") throw new Error("Could not verify the provider account.");
  return data;
}

export async function getOAuthAccountIdentity(provider, accessToken) {
  if (typeof accessToken !== "string" || !accessToken) return null;

  if (provider === "gmail") {
    const profile = await providerProfile(
      "https://openidconnect.googleapis.com/v1/userinfo",
      accessToken
    );
    if (
      profile.email_verified !== true ||
      typeof profile.sub !== "string" ||
      !profile.sub.trim()
    ) {
      return null;
    }
    return {
      email: typeof profile.email === "string" ? profile.email.trim() : "",
      subject: profile.sub.trim(),
    };
  }

  if (provider === "outlook") {
    const profile = await providerProfile(
      "https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName",
      accessToken
    );
    if (typeof profile.id !== "string" || !profile.id.trim()) return null;
    return {
      email:
        typeof profile.mail === "string" && profile.mail.trim()
          ? profile.mail.trim()
          : typeof profile.userPrincipalName === "string"
            ? profile.userPrincipalName.trim()
            : "",
      subject: profile.id.trim(),
    };
  }

  return null;
}