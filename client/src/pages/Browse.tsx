import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Item } from "../api.ts";
import { CardGrid, GridSkeleton } from "../components/ItemCard.tsx";
import { Button, buttonClass, Dialog, Empty, Field, inputClass, LoadError, LoadMore } from "../components/ui.tsx";
import { useDebounced, useOptions, usePages } from "../hooks.ts";

export function Browse() {
  // The search lives in the address, so a result can be shared and the Back button works.
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState(params.get("q") ?? "");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const settled = useDebounced(typed.trim());
  const q = settled.length >= 2 ? settled : "";
  const category = params.get("category") ?? "";
  const place = params.get("place") ?? "";

  function change(name: string, value: string) {
    setParams((old) => {
      if (value) old.set(name, value);
      else old.delete(name);
      return old;
    }, { replace: true });
  }
  useEffect(() => {
    if ((params.get("q") ?? "") !== q) change("q", q);
  }, [q]);
  // The address can also change from outside, for example with the Back button. Then the box follows it.
  const fromAddress = params.get("q") ?? "";
  useEffect(() => {
    if (fromAddress !== q) setTyped(fromAddress);
  }, [fromAddress]);

  const search = new URLSearchParams(Object.entries({ q, category, place }).filter(([, value]) => value)).toString();
  const query = usePages<Item>(["items", search], `/items${search && `?${search}`}`);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  function clear() {
    setTyped("");
    setParams({}, { replace: true });
  }

  const filters = <Filters category={category} place={place} change={change} />;
  const filterCount = [category, place].filter(Boolean).length;
  return (
    <>
      <title>Browse found items | Handback</title>
      <h1 className="text-3xl font-bold sm:text-4xl">Lost something?</h1>
      <p className="mt-2 mb-6 text-lg text-soft">Search what has been handed in, then claim it with a detail only you would know.</p>

      <search className="mb-8 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor="search" className="mb-1 block font-bold">Search</label>
          <input id="search" type="search" value={typed} maxLength={100} onChange={(event) => setTyped(event.target.value)} placeholder="Blue bottle, keys, charger" className={inputClass} />
        </div>
        <div className="hidden gap-3 sm:flex">{filters}</div>
        <Button look="plain" className="sm:hidden" onClick={() => setFiltersOpen(true)}>Filters{filterCount > 0 && ` (${filterCount})`}</Button>
      </search>
      {filtersOpen && (
        <Dialog title="Filters" onClose={() => setFiltersOpen(false)}>
          <div className="grid gap-4">
            {filters}
            <Button onClick={() => setFiltersOpen(false)}>Show items</Button>
          </div>
        </Dialog>
      )}

      {query.isPending ? (
        <GridSkeleton />
      ) : query.isError && !items.length ? (
        <LoadError what="the items" retry={() => query.refetch()} />
      ) : items.length ? (
        <>
          <CardGrid items={items} />
          <LoadMore query={query} />
        </>
      ) : search ? (
        <Empty text={q ? `No items match “${q}”.` : "No items match these filters."}>
          <Button look="plain" onClick={clear}>{q ? "Clear search" : "Clear filters"}</Button>
        </Empty>
      ) : (
        <Empty text="Nothing has been handed in yet.">
          <Link to="/post" className={buttonClass()}>Post a found item</Link>
        </Empty>
      )}
    </>
  );
}

function Filters({ category, place, change }: { category: string; place: string; change: (name: string, value: string) => void }) {
  const { data } = useOptions();
  return (
    <>
      <Field label="Category">
        {(props) => (
          <select {...props} value={category} onChange={(event) => change("category", event.target.value)}>
            <option value="">All categories</option>
            {data?.categories.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        )}
      </Field>
      <Field label="Found at">
        {(props) => (
          <select {...props} value={place} onChange={(event) => change("place", event.target.value)}>
            <option value="">All places</option>
            {data?.places.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        )}
      </Field>
    </>
  );
}
