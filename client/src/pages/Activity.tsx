import type { ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router";
import type { Item, MyClaim, OwnItem } from "../api.ts";
import { CardGrid, GridSkeleton } from "../components/ItemCard.tsx";
import { Bone, buttonClass, Empty, formatDate, LoadError, LoadMore, Tabs, ticketNumber } from "../components/ui.tsx";
import { usePages } from "../hooks.ts";

export function Activity() {
  const { tab = "claims" } = useParams();
  if (!["claims", "posts", "saved"].includes(tab)) return <Navigate to="/activity" replace />;
  return (
    <>
      <title>My activity | Handback</title>
      <h1 className="mb-4 text-3xl font-bold">My activity</h1>
      <Tabs
        label="My activity"
        tabs={[
          { to: "/activity/claims", text: "My claims", current: tab === "claims" },
          { to: "/activity/posts", text: "My posts", current: tab === "posts" },
          { to: "/activity/saved", text: "Saved items", current: tab === "saved" },
        ]}
      />
      {tab === "claims" ? <Claims /> : tab === "posts" ? <Posts /> : <Saved />}
    </>
  );
}

function Row({ item, status, children }: { item: Item; status: string; children: ReactNode }) {
  return (
    <li className="flex gap-4 rounded-xl border border-line bg-card p-4">
      <div className="size-20 shrink-0 overflow-hidden rounded-lg bg-mist">
        {item.photos[0] && <img src={item.photos[0].card} alt="" width="80" height="80" loading="lazy" className="size-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap justify-between gap-x-4">
          <Link to={`/items/${item.id}`} className="font-title text-lg font-semibold break-words underline-offset-4 hover:underline">{item.title}</Link>
          <span className="font-bold">{status}</span>
        </p>
        <p className="text-soft">{ticketNumber(item.id)}</p>
        <div className="mt-2 break-words">{children}</div>
      </div>
    </li>
  );
}

const ListSkeleton = () => (
  <div className="grid gap-4" role="status" aria-label="Loading">{[1, 2, 3].map((n) => <Bone key={n} className="h-32 rounded-xl" />)}</div>
);

const claimStatus = { waiting: "Waiting for the desk", approved: "Approved", rejected: "Not approved", expired: "Not collected in time" };

function Claims() {
  const query = usePages<MyClaim>(["mine", "claims"], "/me/claims");
  if (query.isPending) return <ListSkeleton />;
  if (query.isError) return <LoadError what="your claims" retry={() => query.refetch()} />;
  const claims = query.data.pages.flatMap((page) => page.items);
  if (!claims.length) return <Empty text="You have not claimed anything."><Link to="/" className={buttonClass()}>Browse items</Link></Empty>;
  return (
    <>
      <ul className="grid gap-4">
        {claims.map((claim) => (
          <Row key={claim.id} item={claim.item} status={claim.item.status === "returned" && claim.status === "approved" ? "Returned to you" : claimStatus[claim.status]}>
            {claim.pickupBy && <p className="mb-2 inline-block rounded bg-ticket px-2 py-1 font-bold">Collect from the desk by {formatDate(claim.pickupBy)}</p>}
            <p>Your proof: {claim.proof}</p>
          </Row>
        ))}
      </ul>
      <LoadMore query={query} />
    </>
  );
}

const postStatus = { open: "Open", claimed: "Waiting for pickup", returned: "Returned", archived: "Archived" };

function Posts() {
  const query = usePages<OwnItem>(["mine", "posts"], "/me/posts");
  if (query.isPending) return <ListSkeleton />;
  if (query.isError) return <LoadError what="your posts" retry={() => query.refetch()} />;
  const posts = query.data.pages.flatMap((page) => page.items);
  if (!posts.length) return <Empty text="You have not posted anything."><Link to="/post" className={buttonClass()}>Post a found item</Link></Empty>;
  return (
    <>
      <ul className="grid gap-4">
        {posts.map((item) => (
          <Row key={item.id} item={item} status={postStatus[item.status]}>
            <p>Hidden detail: {item.hiddenDetail}</p>
            {item.status === "open" && (
              <Link to={`/post/${item.id}`} state={{ item }} className="mt-1 inline-flex min-h-11 items-center font-bold underline underline-offset-4">Edit post</Link>
            )}
          </Row>
        ))}
      </ul>
      <LoadMore query={query} />
    </>
  );
}

function Saved() {
  const query = usePages<Item>(["mine", "saves"], "/me/saves");
  if (query.isPending) return <GridSkeleton count={4} />;
  if (query.isError) return <LoadError what="your saved items" retry={() => query.refetch()} />;
  const items = query.data.pages.flatMap((page) => page.items);
  if (!items.length) return <Empty text="Save an item to find it here later."><Link to="/" className={buttonClass()}>Browse items</Link></Empty>;
  return <><CardGrid items={items} /><LoadMore query={query} /></>;
}
