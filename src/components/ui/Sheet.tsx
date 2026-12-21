'use client';

import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible modal built on the native <dialog>: focus is trapped, Esc closes it,
 * the page behind is inert. On phones it docks to the bottom as a sheet.
 */
export function Sheet({ open, onClose, title, description, children }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      {open && (
        <div className="flex max-h-[inherit] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold text-ink">{title}</h2>
              {description && <div className="mt-0.5 text-sm text-ink-muted">{description}</div>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-canvas">
              <X size={20} />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
        </div>
      )}
    </dialog>
  );
}

/** Yes/no confirmation for actions that are hard to undo (rejecting a delivery, etc.). */
export function ConfirmSheet({ open, onClose, onConfirm, title, children, confirmLabel, danger, busy }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; children?: React.ReactNode;
  confirmLabel: string; danger?: boolean; busy?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {children && <div className="mb-5 text-sm text-ink-soft">{children}</div>}
      <div className="flex flex-col-reverse gap-2 xs:flex-row xs:justify-end">
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas">Cancel</button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className={`min-h-11 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${danger ? 'bg-alert-red hover:brightness-95' : 'bg-tycoon-red hover:bg-tycoon-red-hover'}`}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
