"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Selected organisation. Persisted to localStorage so a refresh keeps the
 * user's choice. The id is attached as the `X-Organisation-Id` header on every
 * org-scoped API request (see lib/api.ts). Membership is always re-validated
 * server-side; the stored id is never treated as proof of access.
 */
interface OrgState {
  organisationId: string | null;
  organisationName: string | null;
  setOrg: (id: string, name: string) => void;
  clear: () => void;
}

export const useOrgStore = create<OrgState>()(
  persist(
    (set) => ({
      organisationId: null,
      organisationName: null,
      setOrg: (id, name) =>
        set({ organisationId: id, organisationName: name }),
      clear: () => set({ organisationId: null, organisationName: null }),
    }),
    { name: "platform.selected-org" },
  ),
);

/** Read the selected org id outside of React (e.g. the fetch client). */
export function getSelectedOrgId(): string | null {
  return useOrgStore.getState().organisationId;
}
