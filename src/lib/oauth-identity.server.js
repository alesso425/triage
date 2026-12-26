import { classifyOAuthProviderError, withOAuthApiRetry } from "@/lib/oauth-refresh";

async function providerProfile(url, accessToken, provider) {
  return withOAuthApiRetry(accessToken, async (token) => {
    let response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
    } catch (error) {
      throw classifyOAuthProviderError(error, provider);
    }
    if (!response.ok) {
      throw classifyOAuthProviderError(
        Object.assign(new Error("Could not verify the provider account."), { status: response.status }),
        provider
      );
    }
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object") throw new Error("Could not verify the provider account.");
    return data;
  });
}

export async function getOAuthAccountIdentity(provider, accessToken) {
  if (!String(accessToken || "")) return null;

  if (provider === "gmail") {
    const profile = await providerProfile(
      "https://openidconnect.googleapis.com/v1/userinfo",
      accessToken,
      "Google"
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
      accessToken,
      "Outlook"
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