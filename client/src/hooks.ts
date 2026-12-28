import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, type Option, type Page, type Session } from "./api.ts";
import { showToast } from "./components/Toast.tsx";

export function useSession() {
  const query = useQuery({ queryKey: ["session"], queryFn: () => api<Session>("/me"), staleTime: 60_000 });
  return { user: query.data?.user ?? null, savedIds: query.data?.savedIds ?? [], isLoading: query.isPending };
}

export function useOptions() {
  return useQuery({
    queryKey: ["options"],
    queryFn: () => api<{ categories: Option[]; places: Option[] }>("/options"),
    staleTime: 10 * 60_000,
  });
}

// A list that is read a page at a time, for "Load more".
export function usePages<T>(key: unknown[], path: string) {
  return useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => {
      const cursor = pageParam ? `${path.includes("?") ? "&" : "?"}cursor=${pageParam}` : "";
      return api<Page<T>>(path + cursor, { signal }); // the signal cancels a search that is out of date
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

// Gives back the value only after it has stopped changing for a moment.
export function useDebounced<T>(value: T, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

// Optimistic saving: the bookmark changes at once, and changes back if the server says no.
export function useSaveItem() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ id, save }: { id: number; save: boolean }) => api(`/items/${id}/save`, { method: save ? "PUT" : "DELETE" }),
    onMutate: async ({ id, save }) => {
      await client.cancelQueries({ queryKey: ["session"] });
      setSaved(id, save);
    },
    onError: (_error, change) => {
      setSaved(change.id, !change.save);
      showToast(change.save ? "We could not save that item." : "We could not remove that item.", {
        label: "Retry",
        run: () => mutation.mutate(change),
      });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["mine", "saves"] }),
  });

  function setSaved(id: number, save: boolean) {
    client.setQueryData<Session>(["session"], (old) => {
      if (!old) return old;
      const others = old.savedIds.filter((savedId) => savedId !== id);
      return { ...old, savedIds: save ? [...others, id] : others };
    });
  }
  return mutation;
}
