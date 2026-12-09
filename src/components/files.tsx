"use client";
import { readJson } from "@/lib/http";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { deleteFile } from "@/app/actions/clients";
import { ActionButton } from "./forms";

type F = { id: number; fileName: string; size: number; note: string | null; createdAt: string; user: string };
const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export function FileUpload({ clientId, accept }: { clientId: number; accept: string }) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string }[]>([]);
  const [drag, setDrag] = useState(false);
  const form = useRef<HTMLFormElement>(null), input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  async function send(files: File[]) {
    if (!files.length) return;
    setBusy(true); setMsg([]);
    const fd = new FormData(form.current ?? undefined);
    fd.delete("files");
    files.forEach((f) => fd.append("files", f));
    try {
      const r = await fetch(`/api/clients/${clientId}/files`, { method: "POST", body: fd });
      const d = await readJson<{ results?: { name: string; ok: boolean; error?: string }[] }>(r);
      if (!r.ok) { setMsg([{ ok: false, text: d.message ?? "올리지 못했습니다." }]); return; }
      setMsg((d.results ?? []).map((x) => ({ ok: x.ok, text: `${x.name}: ${x.ok ? "첨부 완료" : x.error}` })));
      form.current?.reset();
      router.refresh();
    } catch { setMsg([{ ok: false, text: "올리지 못했습니다. 연결을 확인해 주세요." }]); } finally { setBusy(false); }
  }
  return (
    <form ref={form} className="space-y-2 border-b border-slate-100 p-4" onSubmit={(e) => { e.preventDefault(); send([...(input.current?.files ?? [])]); }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); send([...e.dataTransfer.files]); }}>
      <div className={`flex flex-wrap items-center gap-2 rounded border-2 border-dashed p-3 ${drag ? "border-navy-600 bg-navy-50" : "border-slate-200"}`}>
        <input ref={input} type="file" name="files" multiple required accept={accept} className="input w-auto min-w-0 flex-1" aria-label="첨부할 파일" />
        <input name="note" maxLength={500} placeholder="설명 (선택)" className="input w-auto flex-1" aria-label="파일 설명" />
        <button className="btn btn-primary" disabled={busy}>{busy ? "올리는 중…" : "첨부"}</button>
      </div>
      <p className="text-xs text-slate-500">파일을 이 칸으로 끌어다 놓아도 됩니다. 엑셀, PDF, 한글, 워드, 이미지, zip 등</p>
      {msg.map((m, i) => <p key={i} role={m.ok ? "status" : "alert"} className={`text-sm ${m.ok ? "text-green-700" : "text-red-600"}`}>{m.text}</p>)}
    </form>
  );
}

export function FileList({ list, editable }: { list: F[]; editable: boolean }) {
  if (!list.length) return <p className="empty">첨부된 파일이 없습니다.</p>;
  return (
    <table className="tbl">
      <thead><tr><th>파일</th><th>설명</th><th className="text-right">크기</th><th>올린 사람</th><th>올린 날짜</th><th></th></tr></thead>
      <tbody>{list.map((f) => (
        <tr key={f.id}>
          <td className="max-w-xs"><a className="link break-all" href={`/api/files/${f.id}`} download>{f.fileName}</a></td>
          <td className="text-slate-600">{f.note}</td>
          <td className="whitespace-nowrap text-right tabular-nums">{fmtSize(f.size)}</td>
          <td className="whitespace-nowrap">{f.user}</td>
          <td className="whitespace-nowrap tabular-nums text-slate-500">{f.createdAt}</td>
          <td className="whitespace-nowrap text-right">
            <a className="btn btn-sm" href={`/api/files/${f.id}`} download>내려받기</a>{" "}
            {editable && <ActionButton className="btn btn-sm btn-danger" confirm={`'${f.fileName}' 파일을 삭제할까요? 되돌릴 수 없습니다.`} action={deleteFile.bind(null, f.id)}>삭제</ActionButton>}
          </td>
        </tr>
      ))}</tbody>
    </table>
  );
}
