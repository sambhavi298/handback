import { useEffect, useState } from "react";

type Action = { label: string; run: () => void };
type Toast = { id: number; text: string; action?: Action };

let show: (toast: Toast) => void = () => {};

export function showToast(text: string, action?: Action) {
  show({ id: Date.now(), text, action });
}

// One message at a time. It floats over the page, so nothing underneath moves.
export function ToastArea() {
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    show = setToast;
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.action ? 10_000 : 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex justify-center md:bottom-8">
      {toast && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-lg bg-ink px-4 py-3 text-white shadow-lg">
          <span>{toast.text}</span>
          {toast.action && (
            <button
              className="min-h-8 font-bold text-ticket underline underline-offset-4"
              onClick={() => {
                toast.action!.run();
                setToast(null);
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
