"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { SessionUserDto } from "./types";

/**
 * Session access hook. `/auth/me` returns the user plus memberships; the app
 * shell uses it to gate rendering and to seed the org switcher.
 */
export function useSession() {
  return useQuery<SessionUserDto>({
    queryKey: ["session"],
    queryFn: () => api.get<SessionUserDto>("/auth/me"),
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return async (): Promise<void> => {
    try {
      await api.post("/auth/logout");
    } catch {
      // Even if the call fails, drop local state and go to login.
    }
    queryClient.clear();
    if (typeof window !== "undefined") {
      window.location.assign("/login");
    }
  };
}
