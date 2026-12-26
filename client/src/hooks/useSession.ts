import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authApi } from "../services/api";
import type { UserRole } from "../types/api";

export function useSession() {
  const query = useQuery({
    queryKey: ["session"],
    queryFn: authApi.me,
    staleTime: 60_000,
    retry: false
  });

  return {
    session: query.data ?? null,
    isLoading: query.isLoading,
    refetch: query.refetch
  };
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: authApi.login,
    onSuccess: (result) => {
      // Staff password verification only produces a pre-auth state. Do not
      // cache a session until the passkey stage has completed.
      if ("user" in result) {
        queryClient.setQueryData(["session"], result);
      }
    }
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: authApi.logout,
    onSuccess: () => {
      queryClient.setQueryData(["session"], null);
      queryClient.clear();
    }
  });
}

export function useCurrentUser() {
  const { session } = useSession();
  return session?.user ?? null;
}

export function roleHome(role: UserRole): string {
  if (role === "admin") {
    return "/admin";
  }

  return role === "patient" ? "/portal" : "/app";
}
