import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef } from "react";
import { Link } from "react-router";
import { messageOf } from "../api.ts";

const looks = {
  main: "bg-green text-white hover:bg-green-deep",
  ticket: "bg-ticket text-ink hover:brightness-95",
  plain: "border border-line bg-card text-ink hover:border-green",
  danger: "border border-danger bg-card text-danger hover:bg-danger-soft",
};

export const buttonClass = (look: keyof typeof looks = "main") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-bold transition-colors disabled:opacity-60 ${looks[look]}`;

export function Button({ look, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof looks }) {
  return <button type="button" {...props} className={`${buttonClass(look)} ${className}`} />;
}

export const inputClass = "min-h-11 w-full rounded-lg border border-line bg-card px-3 py-2 aria-invalid:border-danger";

// A label, its input, a hint and an error message, tied together for screen readers.
export function Field({ label, hint, error, children }: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; className: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-bold">{label}</label>
      {children({ id, className: inputClass, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && <p id={`${id}-note`} className={`mt-1 text-sm ${error ? "font-bold text-danger" : "text-soft"}`}>{note}</p>}
    </div>
  );
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 font-bold text-danger">{messageOf(error)}</p>;
}

// Nothing here yet: says why, and what to do next.
export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border-2 border-dashed border-line px-6 py-16 text-center">
      <p className="font-title text-xl font-semibold text-balance">{text}</p>
      {children}
    </div>
  );
}

// Something broke. This is different from having nothing to show.
export function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 rounded-xl bg-danger-soft px-6 py-16 text-center">
      <p className="font-title text-xl font-semibold">We could not load {what}.</p>
      <Button look="plain" onClick={retry}>Try again</Button>
    </div>
  );
}

export const Bone = ({ className = "" }: { className?: string }) => (
  <div aria-hidden className={`animate-pulse rounded bg-mist ${className}`} />
);

export function LoadMore({ query }: { query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  if (!query.hasNextPage) return null;
  return (
    <div className="mt-8 text-center">
      <Button look="plain" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        {query.isFetchingNextPage ? "Loading…" : "Load more"}
      </Button>
    </div>
  );
}

export function Tabs({ label, tabs }: { label: string; tabs: { to: string; text: string; current: boolean }[] }) {
  return (
    <nav aria-label={label} className="mb-6 flex gap-6 overflow-x-auto border-b border-line">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={tab.current ? "page" : undefined}
          className={`-mb-px flex min-h-11 items-center border-b-4 whitespace-nowrap ${tab.current ? "border-green font-bold" : "border-transparent text-soft hover:text-ink"}`}
        >
          {tab.text}
        </Link>
      ))}
    </nav>
  );
}

// Asks "are you sure?" before something that cannot be undone.
export function Confirm({ title, text, action, busy, onYes, onClose }: {
  title: string;
  text: string;
  action: string;
  busy: boolean;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="mb-6">{text}</p>
      <div className="flex justify-end gap-3">
        <Button look="plain" onClick={onClose}>Cancel</Button>
        <Button disabled={busy} onClick={onYes}>{action}</Button>
      </div>
    </Dialog>
  );
}

// Opens from the bottom on phones and in the middle on larger screens.
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      className="mx-auto mt-auto mb-0 w-full max-w-none rounded-t-2xl bg-card text-ink sm:mb-auto sm:max-w-md sm:rounded-2xl"
    >
      <div className="p-6">
        <h2 id={id} className="mb-4 text-xl font-bold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));

export const ticketNumber = (id: number) => `No. ${String(id).padStart(4, "0")}`;
