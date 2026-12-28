import { Link, useLocation, useNavigate, useViewTransitionState } from "react-router";
import type { Item } from "../api.ts";
import { useSaveItem, useSession } from "../hooks.ts";
import { Bone, formatDate, ticketNumber } from "./ui.tsx";

export function SaveButton({ item, withText = false }: { item: Item; withText?: boolean }) {
  const { user, savedIds } = useSession();
  const save = useSaveItem();
  const navigate = useNavigate();
  const location = useLocation();
  const isSaved = savedIds.includes(item.id);

  function press() {
    if (user) save.mutate({ id: item.id, save: !isSaved });
    else navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }
  return (
    <button
      type="button"
      onClick={press}
      aria-pressed={isSaved}
      aria-label={withText ? undefined : `Save ${item.title}`}
      className="inline-flex size-11 items-center justify-center gap-2 rounded-lg border border-line bg-card font-bold hover:border-green data-text:w-auto data-text:px-4"
      data-text={withText || undefined}
    >
      <svg viewBox="0 0 24 24" className={`size-5 stroke-green stroke-2 ${isSaved ? "fill-ticket" : "fill-none"}`} aria-hidden>
        <path d="M6 3h12v18l-6-5-6 5z" strokeLinejoin="round" />
      </svg>
      {withText && (isSaved ? "Saved" : "Save")}
    </button>
  );
}

// Shown when there is no photo, for example for ID cards.
export function NoPhoto({ item }: { item: Item }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-1 bg-green p-4 text-center text-white">
      <span className="font-title text-xl font-bold">{item.category.name}</span>
      <span className="text-sm text-mist">No photo</span>
    </div>
  );
}

const cardClass = "relative flex flex-col overflow-hidden rounded-xl border border-line bg-card";

// `eager` is for the first row, which is on screen straight away. Other photos wait until scrolled near.
export function ItemCard({ item, eager }: { item: Item; eager: boolean }) {
  const to = `/items/${item.id}`;
  const isOpening = useViewTransitionState(to);
  const photo = item.photos[0];
  return (
    <article className={cardClass}>
      <div className="aspect-4/3 bg-mist" style={{ viewTransitionName: isOpening ? "item-photo" : undefined }}>
        {photo ? (
          <img
            src={photo.card}
            alt=""
            width={photo.width}
            height={photo.height}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : "auto"}
            className="size-full object-cover"
          />
        ) : (
          <NoPhoto item={item} />
        )}
      </div>
      <div className="flex-1 p-4">
        <h2 className="line-clamp-2 min-h-14 text-lg leading-7 font-semibold">
          {/* The link covers the whole card, except the Save button. */}
          <Link to={to} viewTransition className="after:absolute after:inset-0">{item.title}</Link>
        </h2>
        <p className="truncate text-soft">{item.place.name}, {formatDate(item.foundOn)}</p>
      </div>
      <div className="perforated flex items-center justify-between px-4 py-2">
        <span className="font-title font-bold tabular-nums">{ticketNumber(item.id)}</span>
        <span className="relative"><SaveButton item={item} /></span>
      </div>
    </article>
  );
}

// The same boxes as a real card, so nothing moves when the real ones arrive.
export function CardSkeleton() {
  return (
    <div className={cardClass}>
      <Bone className="aspect-4/3 rounded-none" />
      <div className="flex-1 p-4">
        <div className="min-h-14"><Bone className="h-5 w-3/4" /></div>
        <div className="flex h-6 items-center"><Bone className="h-4 w-1/2" /></div>
      </div>
      <div className="perforated flex h-[62px] items-center px-4"><Bone className="h-4 w-16" /></div>
    </div>
  );
}

export const gridClass = "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4";

export function CardGrid({ items }: { items: Item[] }) {
  return <div className={gridClass}>{items.map((item, i) => <ItemCard key={item.id} item={item} eager={i < 4} />)}</div>;
}

export function GridSkeleton({ count = 8 }) {
  return (
    <div className={gridClass} role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => <CardSkeleton key={i} />)}
    </div>
  );
}
