import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { api, type DeskClaim, messageOf } from "../api.ts";
import { showToast } from "../components/Toast.tsx";
import { Bone, Button, Confirm, Empty, formatDate, LoadError, LoadMore, Tabs, ticketNumber } from "../components/ui.tsx";
import { usePages, useSession } from "../hooks.ts";

export function Desk() {
  const { tab = "waiting" } = useParams();
  if (tab !== "waiting" && tab !== "pickup") return <Navigate to="/desk" replace />;
  return (
    <>
      <title>Desk | Handback</title>
      <h1 className="mb-4 text-3xl font-bold">Desk</h1>
      <Tabs
        label="Desk"
        tabs={[
          { to: "/desk/waiting", text: "Claims to decide", current: tab === "waiting" },
          { to: "/desk/pickup", text: "Ready for pickup", current: tab === "pickup" },
        ]}
      />
      <Queue key={tab} view={tab} />
    </>
  );
}

// Stacked cards on phones. On laptops the same boxes line up as a table.
const columns = "lg:grid lg:grid-cols-[1.2fr_1.500fr_1.500fr_auto] lg:gap-6";

function Queue({ view }: { view: "waiting" | "pickup" }) {
  const query = usePages<DeskClaim>(["desk", view], `/desk/claims?view=${view}`);
  if (query.isPending) {
    return <div className="grid gap-4" role="status" aria-label="Loading">{[1, 2, 3].map((n) => <Bone key={n} className="h-72 rounded-xl lg:h-36" />)}</div>;
  }
  if (query.isError) return <LoadError what="the claims" retry={() => query.refetch()} />;
  const claims = query.data.pages.flatMap((page) => page.items);
  if (!claims.length) return <Empty text={view === "waiting" ? "Every claim has been decided." : "Nothing is waiting to be collected."} />;
  return (
    <>
      <div aria-hidden className={`mb-2 hidden px-5 text-soft ${columns}`}>
        <span>Item</span><span>Claimant’s proof</span><span>Hidden detail</span><span className="w-52" />
      </div>
      <ul className="grid gap-4">{claims.map((claim) => <ClaimRow key={claim.id} claim={claim} view={view} />)}</ul>
      <LoadMore query={query} />
    </>
  );
}

const actions = {
  approve: { button: "Approve", title: "Approve this claim?", text: "The item will be held for 7 days and the claimant will get an email.", done: "Claim approved." },
  reject: { button: "Reject", title: "Reject this claim?", text: "The claimant will get an email. The item stays open for others.", done: "Claim rejected." },
  return: { button: "Mark as returned", title: "Hand over this item?", text: "Check that the person collecting it is the claimant.", done: "Item returned." },
};

function ClaimRow({ claim, view }: { claim: DeskClaim; view: "waiting" | "pickup" }) {
  const { user } = useSession();
  const [asking, setAsking] = useState<keyof typeof actions | null>(null);
  const client = useQueryClient();
  const act = useMutation({
    mutationFn: (name: keyof typeof actions) =>
      api(name === "return" ? `/desk/items/${claim.item.id}/return` : `/desk/claims/${claim.id}/${name}`, { method: "POST" }),
    onSuccess: (_data, name) => showToast(actions[name].done),
    onError: (error) => showToast(messageOf(error)),
    onSettled: () => {
      setAsking(null);
      // The desk changed an item, so every list that may show it is out of date.
      for (const key of ["desk", "items", "item", "mine"]) client.invalidateQueries({ queryKey: [key] });
    },
  });
  const isOwn = claim.claimant.id === user?.id;
  const label = "mb-1 text-sm text-soft lg:sr-only";
  return (
    <li className={`grid gap-4 rounded-xl border border-line bg-card p-5 ${columns}`}>
      <div className="min-w-0">
        <Link to={`/items/${claim.item.id}`} className="font-title text-lg font-semibold break-words underline-offset-4 hover:underline">{claim.item.title}</Link>
        <p className="text-soft">{ticketNumber(claim.item.id)}, {claim.item.place.name}</p>
        <p className="mt-2 break-words">
          {claim.claimant.name}
          {claim.claimant.role !== "member" && <strong> (staff account)</strong>}
          <br /><span className="text-soft">{claim.claimant.email}</span>
        </p>
        <p className="text-soft">{claim.item.pickupBy ? `Collect by ${formatDate(claim.item.pickupBy)}` : `Claimed ${formatDate(claim.createdAt)}`}</p>
      </div>
      <div className="min-w-0"><p className={label}>Claimant’s proof</p><p className="break-words whitespace-pre-line">{claim.proof}</p></div>
      <div className="min-w-0"><p className={label}>Hidden detail</p><p className="break-words whitespace-pre-line rounded-lg border-2 border-ticket p-3">{claim.item.hiddenDetail}</p></div>
      <div className="flex flex-wrap items-start gap-3 lg:w-52">
        {isOwn ? (
          <p className="text-soft">This is your own claim. Someone else must handle it.</p>
        ) : view === "waiting" ? (
          <><Button onClick={() => setAsking("approve")}>Approve</Button><Button look="danger" onClick={() => setAsking("reject")}>Reject</Button></>
        ) : (
          <Button onClick={() => setAsking("return")}>Mark as returned</Button>
        )}
      </div>
      {asking && (
        <Confirm title={actions[asking].title} text={actions[asking].text} action={actions[asking].button} busy={act.isPending} onYes={() => act.mutate(asking)} onClose={() => setAsking(null)} />
      )}
    </li>
  );
}
