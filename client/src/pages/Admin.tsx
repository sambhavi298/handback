import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, useParams } from "react-router";
import { type Account, api, type AuditEntry, messageOf, type Option, type Role } from "../api.ts";
import { showToast } from "../components/Toast.tsx";
import { Bone, Button, Confirm, Empty, inputClass, LoadError, LoadMore, Tabs } from "../components/ui.tsx";
import { useDebounced, useOptions, usePages, useSession } from "../hooks.ts";

export function Admin() {
  const { tab = "accounts" } = useParams();
  if (!["accounts", "lists", "audit"].includes(tab)) return <Navigate to="/admin" replace />;
  return (
    <>
      <title>Admin | Handback</title>
      <h1 className="mb-4 text-3xl font-bold">Admin</h1>
      <Tabs
        label="Admin"
        tabs={[
          { to: "/admin/accounts", text: "Accounts", current: tab === "accounts" },
          { to: "/admin/lists", text: "Categories and places", current: tab === "lists" },
          { to: "/admin/audit", text: "Audit log", current: tab === "audit" },
        ]}
      />
      {tab === "accounts" ? <Accounts /> : tab === "lists" ? <Lists /> : <Audit />}
    </>
  );
}

const Loading = () => <Bone className="h-96 rounded-xl" />;

function Accounts() {
  const [typed, setTyped] = useState("");
  const q = useDebounced(typed.trim());
  const query = usePages<Account>(["admin", "users", q], `/admin/users?q=${encodeURIComponent(q)}`);
  const accounts = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <label htmlFor="find-account" className="mb-1 block font-bold">Find an account</label>
      <input id="find-account" type="search" value={typed} onChange={(event) => setTyped(event.target.value)} className={`${inputClass} mb-6 max-w-sm`} />
      {query.isPending ? <Loading /> : query.isError ? (
        <LoadError what="the accounts" retry={() => query.refetch()} />
      ) : accounts.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">{accounts.map((account) => <AccountRow key={account.id} account={account} />)}</ul>
      ) : (
        <Empty text="No account matches that." />
      )}
      <LoadMore query={query} />
    </>
  );
}

const roleNames: Record<Role, string> = { member: "Member", staff: "Desk staff", admin: "Admin" };

function AccountRow({ account }: { account: Account }) {
  const { user } = useSession();
  const client = useQueryClient();
  const [change, setChange] = useState<{ role?: Role; isSuspended?: boolean } | null>(null);
  const save = useMutation({
    mutationFn: () => api(`/admin/users/${account.id}`, { method: "PATCH", body: change }),
    onSuccess: () => showToast("Account updated."),
    onError: (error) => showToast(messageOf(error)),
    onSettled: () => {
      setChange(null);
      client.invalidateQueries({ queryKey: ["admin"] });
    },
  });
  const isMe = account.id === user?.id;
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-bold break-words">{account.name}{isMe && " (you)"}{account.isSuspended && <span className="text-danger"> Suspended</span>}</p>
        <p className="break-words text-soft">{account.email}</p>
      </div>
      <select aria-label={`Role of ${account.name}`} value={account.role} disabled={isMe} onChange={(event) => setChange({ role: event.target.value as Role })} className={`${inputClass} w-36! disabled:opacity-60`}>
        {Object.entries(roleNames).map(([role, text]) => <option key={role} value={role}>{text}</option>)}
      </select>
      <Button look={account.isSuspended ? "plain" : "danger"} className="w-28" disabled={isMe} onClick={() => setChange({ isSuspended: !account.isSuspended })}>
        {account.isSuspended ? "Restore" : "Suspend"}
      </Button>
      {change && (
        <Confirm
          title={change.role ? `Make ${account.name} ${roleNames[change.role].toLowerCase()}?` : `${change.isSuspended ? "Suspend" : "Restore"} ${account.name}?`}
          text={change.isSuspended ? "They will be logged out everywhere at once." : "This takes effect at once and is written to the audit log."}
          action="Confirm" busy={save.isPending} onYes={() => save.mutate()} onClose={() => setChange(null)}
        />
      )}
    </li>
  );
}

function Lists() {
  const query = useOptions();
  if (query.isPending) return <Loading />;
  if (query.isError) return <LoadError what="the lists" retry={() => query.refetch()} />;
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <EditList title="Categories" path="/admin/categories" options={query.data.categories} />
      <EditList title="Places" path="/admin/places" options={query.data.places} />
    </div>
  );
}

function EditList({ title, path, options }: { title: string; path: string; options: Option[] }) {
  const client = useQueryClient();
  const [renaming, setRenaming] = useState<number | null>(null);
  const send = useMutation({
    mutationFn: ({ id, method, body }: { id?: number; method: string; body?: object }) => api(id ? `${path}/${id}` : path, { method, body }),
    onSuccess: () => {
      setRenaming(null);
      return client.invalidateQueries({ queryKey: ["options"] });
    },
    onError: (error) => showToast(messageOf(error)),
  });
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">{title}</h2>
      <form
        className="mb-4 flex gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          send.mutate({ method: "POST", body: { name: new FormData(form).get("name") } }, { onSuccess: () => form.reset() });
        }}
      >
        <input name="name" aria-label={`New name for ${title.toLowerCase()}`} required minLength={2} maxLength={40} className={inputClass} />
        <Button type="submit" disabled={send.isPending}>Add</Button>
      </form>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {options.map((option) => (
          <li key={option.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
            {renaming === option.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  send.mutate({ id: option.id, method: "PATCH", body: { name: new FormData(event.currentTarget).get("name") } });
                }}
              >
                <input name="name" aria-label={`Rename ${option.name}`} defaultValue={option.name} required minLength={2} maxLength={40} autoFocus className={inputClass} />
                <Button type="submit" disabled={send.isPending}>Save</Button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1 break-words">{option.name}</span>
                {option.allowsPhotos !== undefined && (
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5 accent-green" checked={option.allowsPhotos} onChange={() => send.mutate({ id: option.id, method: "PATCH", body: { allowsPhotos: !option.allowsPhotos } })} />
                    Photos
                  </label>
                )}
                <button type="button" aria-label={`Rename ${option.name}`} className="min-h-11 px-2 underline underline-offset-4" onClick={() => setRenaming(option.id)}>Rename</button>
                <button type="button" aria-label={`Delete ${option.name}`} className="min-h-11 px-2 text-danger underline underline-offset-4" onClick={() => send.mutate({ id: option.id, method: "DELETE" })}>Delete</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const formatTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

function Audit() {
  const query = usePages<AuditEntry>(["admin", "audit"], "/admin/audit");
  if (query.isPending) return <Loading />;
  if (query.isError) return <LoadError what="the audit log" retry={() => query.refetch()} />;
  const entries = query.data.pages.flatMap((page) => page.items);
  if (!entries.length) return <Empty text="Nothing has been recorded yet." />;
  return (
    <>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {entries.map((entry) => (
          <li key={entry.id} className="flex flex-wrap gap-x-6 gap-y-1 p-4">
            <time className="w-48 text-soft tabular-nums">{formatTime.format(new Date(entry.createdAt))}</time>
            <span className="min-w-0 flex-1 basis-56 break-words"><strong>{entry.action}</strong>: {entry.target}</span>
            <span className="text-soft">{entry.actor?.name ?? "Automatic clean-up"}</span>
          </li>
        ))}
      </ul>
      <LoadMore query={query} />
    </>
  );
}
