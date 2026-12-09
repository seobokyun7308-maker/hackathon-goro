"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Result } from "@/lib/const";

type Action = (fd: FormData) => Promise<Result>;

/** 실패해도 입력값이 지워지지 않는 폼 */
export function ActionForm({ action, children, submit = "저장", className, onDone, reset, draftKey }: {
  action: Action; children: React.ReactNode; submit?: string; className?: string; onDone?: (r: Result) => void; reset?: boolean; draftKey?: string;
}) {
  const [msg, setMsg] = useState<Result | null>(null);
  const [busy, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);

  // 작성 중 내용 자동 저장 (브라우저 탭을 닫으면 사라짐)
  useEffect(() => {
    if (!draftKey || !ref.current) return;
    try {
      const d = JSON.parse(sessionStorage.getItem(draftKey) ?? "{}") as Record<string, string>;
      for (const [k, v] of Object.entries(d)) {
        const el = ref.current.elements.namedItem(k);
        if (el && "value" in el) el.value = v;
      }
    } catch { /* 저장소를 쓸 수 없으면 무시 */ }
  }, [draftKey]);
  const saveDraft = () => {
    if (!draftKey || !ref.current) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify(Object.fromEntries([...new FormData(ref.current)].filter(([, v]) => typeof v === "string")))); } catch { /* 무시 */ }
  };

  return (
    <form ref={ref} onChange={saveDraft} onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget, fd = new FormData(form);
      start(async () => {
        const r = await action(fd);
        setMsg(r ?? null);
        if (!r?.ok) return;
        if (draftKey) try { sessionStorage.removeItem(draftKey); } catch { /* 무시 */ }
        if (reset) form.reset();
        onDone?.(r);
      });
    }}>
      <div className={className ?? "grid grid-cols-2 gap-3"}>{children}</div>
      {msg?.message && <p role="status" className={`mt-3 text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.message}</p>}
      <div className="mt-4 flex justify-end"><button className="btn btn-primary" disabled={busy}>{busy ? "처리 중…" : submit}</button></div>
    </form>
  );
}

export function Modal({ title, onClose, children, width = "w-[min(640px,94vw)]" }: { title: string; onClose: () => void; children: React.ReactNode; width?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className={`m-auto max-h-[90vh] ${width} whitespace-normal rounded-xl p-0 text-left shadow-2xl backdrop:bg-slate-900/40`}>
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h2 className="h1">{title}</h2>
        <button type="button" className="text-xl text-slate-400 hover:text-slate-700" aria-label="닫기" onClick={() => ref.current?.close()}>×</button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

export function ModalForm({ label, title, action, children, submit, className = "btn btn-primary", draftKey }: {
  label: React.ReactNode; title: string; action: Action; children: React.ReactNode; submit?: string; className?: string; draftKey?: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
    {open && <Modal title={title} onClose={() => setOpen(false)}>
      <ActionForm action={action} submit={submit} draftKey={draftKey} onDone={() => setOpen(false)}>{children}</ActionForm>
    </Modal>}
  </>;
}

/** 내용만 보여주는 창 */
export function ModalView({ label, title, children, className = "btn btn-sm" }: { label: string; title: string; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
    {open && <Modal title={title} onClose={() => setOpen(false)}>{children}</Modal>}
  </>;
}

export function ActionButton({ action, children, confirm: ask, className = "btn", to, title }: {
  action: () => Promise<Result | void>; children: React.ReactNode; confirm?: string; className?: string; to?: string; title?: string;
}) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <button type="button" title={title} aria-label={title} className={className} disabled={busy} onClick={(e) => {
      e.stopPropagation();
      if (ask && !window.confirm(ask)) return;
      start(async () => {
        const r = await action();
        if (r?.message) window.alert(r.message);
        if (r?.ok && to) router.push(to);
      });
    }}>{children}</button>
  );
}
