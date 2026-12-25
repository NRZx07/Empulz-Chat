import { startRegistration } from "@simplewebauthn/browser";
import { apiClient } from "./api-client";

export interface PasskeySummary {
  id: string;
  credentialId: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function listPasskeys(): Promise<PasskeySummary[]> {
  const res = await apiClient<{ passkeys: PasskeySummary[] }>("/auth/passkeys");
  return res.passkeys ?? [];
}

export async function registerPasskey(): Promise<PasskeySummary> {
  const options = await apiClient<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
    "/auth/passkeys/register-options",
    { method: "POST" },
  );
  const regResponse = await startRegistration({ optionsJSON: options });
  const verified = await apiClient<{ ok: true; passkey: PasskeySummary }>(
    "/auth/passkeys/register-verify",
    {
      method: "POST",
      body: JSON.stringify({ response: regResponse }),
    },
  );
  return verified.passkey;
}
