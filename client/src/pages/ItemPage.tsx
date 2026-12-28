import { type InfiniteData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ApiError, type Item, messageOf, type Page } from "../api.ts";
import { NoPhoto, SaveButton } from "../components/ItemCard.tsx";
import { showToast } from "../components/Toast.tsx";
import { Bone, Button, buttonClass, Confirm, Field, formatDate, FormError, LoadError, ticketNumber } from "../components/ui.tsx";
import { useSession } from "../hooks.ts";

export function ItemPage() {
  const id = Number(useParams().id);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["item", id],
    queryFn: async () => (await api<{ item: Item }>(`/items/${id}`)).item,
    // If the item is already in a list we loaded, show that copy at once while the fresh one loads.
    placeholderData: () =>
      client
        .getQueriesData<InfiniteData<Page<Item>>>({ queryKey: ["items"] })
        .flatMap(([, data]) => data?.pages.flatMap((page) => page.items) ?? [])
        .find((item) => item.id === id),
  });

  if (query.isPending) return <ItemSkeleton />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status < 500 && query.error.status > 0) {
      return (
        <div className="py-16 text-center">
          <h1 className="mb-6 text-2xl font-bold">This item is not here any more.</h1>
          <Link to="/" className={buttonClass()}>Browse items</Link>
        </div>
      );
    }
    return <LoadError what="this item" retry={() => query.refetch()} />;
  }
  return <Details key={id} item={query.data} />;
}

const layout = "grid gap-8 lg:grid-cols-[3fr_2fr]";

function ItemSkeleton() {
  return (
    <div className={layout} role="status" aria-label="Loading">
      <Bone className="aspect-4/3 rounded-xl" />
      <div className="grid content-start gap-4">
        <Bone className="h-6 w-24" /><Bone className="h-9 w-3/4" /><Bone className="h-24" /><Bone className="h-11" />
      </div>
    </div>
  );
}

const statusText = {
  open: null,
  claimed: "A claim was approved. This item is waiting to be collected.",
  returned: "This item is back with its owner.",
  archived: "Nobody claimed this item, so it was archived. Ask at the desk about it.",
};

function Details({ item }: { item: Item }) {
  const { user } = useSession();
  const [shown, setShown] = useState(0);
  const photo = item.photos[shown];
  return (
    <article className={layout}>
      <title>{`${item.title} | Handback`}</title>
      <div>
        {/* A fixed box, so the page never moves while a photo loads. */}
        <div className="aspect-4/3 overflow-hidden rounded-xl border border-line bg-mist" style={{ viewTransitionName: "item-photo" }}>
          {photo ? (
            // The small photo is already on the device. It fills the box until the large one arrives.
            <img
              key={photo.full}
              src={photo.full}
              alt={`${item.title}, photo ${shown + 1} of ${item.photos.length}`}
              width={photo.width}
              height={photo.height}
              className="size-full bg-contain bg-center bg-no-repeat object-contain"
              style={{ backgroundImage: `url(${photo.card})` }}
            />
          ) : (
            <NoPhoto item={item} />
          )}
        </div>
        {item.photos.length > 1 && (
          <div className="mt-3 flex gap-3">
            {item.photos.map((each, i) => (
              <button key={each.card} type="button" aria-label={`Show photo ${i + 1}`} aria-pressed={i === shown} onClick={() => setShown(i)} className="size-20 overflow-hidden rounded-lg border-2 border-line aria-pressed:border-green">
                <img src={each.card} alt="" width="80" height="80" className="size-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <p className="mb-3 inline-block rounded bg-ticket px-2 py-1 font-title font-bold tabular-nums">{ticketNumber(item.id)}</p>
        <h1 className="text-3xl font-bold break-words">{item.title}</h1>
        {item.description && <p className="mt-3 break-words whitespace-pre-line">{item.description}</p>}
        <dl className="my-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-y border-line py-4">
          <dt className="text-soft">Found at</dt><dd className="font-bold">{item.place.name}</dd>
          <dt className="text-soft">Found on</dt><dd className="font-bold">{formatDate(item.foundOn)}</dd>
          <dt className="text-soft">Category</dt><dd className="font-bold">{item.category.name}</dd>
        </dl>
        {statusText[item.status] && <p className="mb-6 rounded-lg bg-mist px-4 py-3">{statusText[item.status]}</p>}
        <Claim item={item} />
        {user && user.role !== "member" && <RemovePost item={item} />}
      </div>
    </article>
  );
}

function Claim({ item }: { item: Item }) {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const claim = useMutation({
    mutationFn: (proof: string) => api(`/items/${item.id}/claims`, { method: "POST", body: { proof } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["mine", "claims"] }),
  });

  if (claim.isSuccess) {
    return (
      <div role="status" className="rounded-xl border border-line bg-card p-5">
        <h2 className="text-lg font-bold">Your claim is with the desk</h2>
        <p className="mt-1 mb-4 text-soft">Staff will compare your description with the item. You will get an email when they decide.</p>
        <Link to="/activity/claims" className="font-bold underline underline-offset-4">See my claims</Link>
      </div>
    );
  }
  if (!open || item.status !== "open") {
    return (
      <div className="flex flex-wrap gap-3">
        {item.status === "open" &&
          (user ? (
            <Button onClick={() => setOpen(true)}>Claim this item</Button>
          ) : (
            <Link to={`/login?next=/items/${item.id}`} className={buttonClass()}>Log in to claim</Link>
          ))}
        <SaveButton item={item} withText />
      </div>
    );
  }
  return (
    <form
      className="grid gap-4 rounded-xl border border-line bg-card p-5"
      onSubmit={(event) => {
        event.preventDefault();
        claim.mutate(String(new FormData(event.currentTarget).get("proof")));
      }}
    >
      <Field
        label="How can you prove it is yours?"
        hint="Describe something the photo does not show, such as a mark, a sticker or what is inside. Only desk staff will read this."
        error={claim.error instanceof ApiError ? claim.error.fields.proof : undefined}
      >
        {(props) => <textarea {...props} name="proof" rows={4} required minLength={10} maxLength={500} autoFocus />}
      </Field>
      <FormError error={claim.error} />
      <div className="flex gap-3">
        <Button type="submit" disabled={claim.isPending}>{claim.isPending ? "Sending…" : "Send claim"}</Button>
        <Button look="plain" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

function RemovePost({ item }: { item: Item }) {
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api(`/desk/items/${item.id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["items"] });
      showToast("The post was removed.");
      navigate("/");
    },
    onError: (error) => showToast(messageOf(error)),
  });
  return (
    <div className="mt-8 border-t border-line pt-6">
      <Button look="danger" onClick={() => setAsking(true)}>Remove post</Button>
      {asking && (
        <Confirm title="Remove this post?" text="The post, its photos and its claims will be deleted. This cannot be undone." action="Remove post" busy={remove.isPending} onYes={() => remove.mutate()} onClose={() => setAsking(false)} />
      )}
    </div>
  );
}
