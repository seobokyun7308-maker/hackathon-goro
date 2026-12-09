"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importStatements } from "@/app/actions/books";
import { saveMemo } from "@/app/actions/clients";
import { FsPreview, type ParseResult } from "./books";
import { Modal } from "./forms";

type DocRes = ParseResult & {
  kind: "pdf" | "image"; pages: number; text: string; masked: number;
  bizNos: string[]; ownMatch: boolean; others: { id: number; name: string; code: string | null }[];
};
const MEMO_MAX = 5000;

/**
 * PDF·이미지 불러오기: 파일을 읽어(PDF 글자 정보 / 이미지 글자 인식) 미리보기한 뒤
 * 재무제표·메모로 등록하고, 원본은 첨부파일로 보관합니다. 무엇을 저장할지는 사용자가 고릅니다.
 */
export function DocImport({ clientId, canBooks, canMemo, label = "PDF·이미지 불러오기", className = "btn btn-sm" }: { clientId: number; canBooks: boolean; canMemo: boolean; label?: string; className?: string }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [file, setFile] = useState<File | null>(null), [res, setRes] = useState<DocRes | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [doFs, setDoFs] = useState(false), [doMemo, setDoMemo] = useState(false), [doFile, setDoFile] = useState(true);
  const [memo, setMemo] = useState(""), [saving, setSaving] = useState(false), [done, setDone] = useState<string[]>([]);
  const router = useRouter();
  const close = () => { setOpen(false); setRes(null); setFile(null); setErr(""); setDone([]); };
  const isImg = !!file && !/\.pdf$/i.test(file.name);

  async function read(form: HTMLFormElement) {
    const fd = new FormData(form);
    const f = fd.get("file");
    if (!(f instanceof File) || !f.size) { setErr("파일을 선택해 주세요."); return; }
    setBusy(true); setErr(""); setFile(f);
    try {
      const r = await fetch(`/api/clients/${clientId}/read-doc`, { method: "POST", body: fd });
      const d = await r.json() as DocRes & { message?: string };
      if (!r.ok) { setErr(d.message ?? "읽지 못했습니다."); return; }
      setRes(d); setPick(new Set(d.years.map((y) => y.year)));
      const fs = canBooks && d.years.length > 0;
      // 원본에 주민등록번호가 있으면 파일째 보관하지 않습니다(이 시스템은 주민등록번호를 저장하지 않음).
      setDoFs(fs); setDoMemo(canMemo && !fs); setDoFile(canMemo && d.masked === 0);
      setMemo(`[${d.kind === "pdf" ? "PDF" : "이미지"}에서 읽은 내용] ${d.fileName}\n\n${d.text}`.slice(0, MEMO_MAX));
    } catch { setErr("읽지 못했습니다. 연결을 확인해 주세요."); } finally { setBusy(false); }
  }

  async function save() {
    if (!res || !file) return;
    setSaving(true); setErr("");
    const ok: string[] = [];
    try {
      if (doFs && pick.size) {
        const items = res.years.filter((y) => pick.has(y.year)).map((y) => ({ year: y.year, data: y.data }));
        const r = await importStatements(clientId, items, res.fileName, res.kind === "pdf" ? "PDF" : "이미지");
        if (!r.ok) throw new Error(r.message ?? "재무제표를 저장하지 못했습니다.");
        ok.push(r.message ?? "재무제표 저장");
      }
      if (doMemo) {
        const fd = new FormData(); fd.set("content", memo);
        const r = await saveMemo(clientId, null, fd);
        if (!r.ok) throw new Error(r.message ?? "메모를 저장하지 못했습니다.");
        ok.push("메모 등록");
      }
      if (doFile && res.masked === 0) {
        const fd = new FormData(); fd.append("files", file); fd.set("note", doFs ? "재무제표 원본" : "PDF·이미지 불러오기 원본");
        const r = await fetch(`/api/clients/${clientId}/files`, { method: "POST", body: fd });
        const d = await r.json() as { results?: { ok: boolean; error?: string }[]; message?: string };
        const bad = d.results?.find((x) => !x.ok);
        if (!r.ok || bad) throw new Error(bad?.error ?? d.message ?? "원본 파일을 첨부하지 못했습니다.");
        ok.push("원본 첨부");
      }
      setDone(ok); router.refresh();
    } catch (e) {
      setErr(`${ok.length ? `${ok.join(", ")}까지 완료. ` : ""}${(e as Error).message}`);
      if (ok.length) router.refresh();
    } finally { setSaving(false); }
  }

  const nothing = !(doFs && pick.size) && !doMemo && !(doFile && res?.masked === 0);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
    {open && <Modal title="PDF·이미지 불러오기" onClose={close} width="w-[min(1000px,96vw)]">
      {done.length ? <div className="space-y-3">
        <p className="text-sm text-green-700">✓ {done.join(" · ")} 완료</p>
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => { setRes(null); setFile(null); setDone([]); }}>다른 파일 불러오기</button><button type="button" className="btn btn-primary" onClick={close}>닫기</button></div>
      </div> : !res ? <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); read(e.currentTarget); }}>
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <label className="block"><span className="lbl">파일 (PDF·PNG·JPG, 20MB 이하)</span><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <label className="block"><span className="lbl">당기 연도 (재무제표, 자동 인식 실패 시)</span><input type="number" name="year" min={2000} max={2100} className="input" placeholder="예: 2025" /></label>
        </div>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-600">
          <li><b>재무제표 PDF</b>(세무사랑Pro 일괄출력 등): 재무상태표·손익계산서 금액을 읽어 <b>재무제표 분석</b>에 연도별로 등록합니다. 파일의 합계와 자동 계산을 대조해 보여 줍니다.</li>
          <li><b>그 밖의 PDF·캡처 이미지</b>: 읽은 글을 고쳐서 <b>메모</b>로 등록합니다. 원본은 <b>첨부파일</b>로 보관할 수 있습니다.</li>
          <li>모든 읽기는 이 서버 안에서 처리하며 외부로 보내지 않습니다. <b>주민등록번호로 보이는 숫자는 자동으로 가립니다.</b></li>
          <li>이미지는 글자 인식(OCR)으로 읽어 <b>숫자·이름이 틀릴 수 있습니다</b>. 등록 전 원본과 꼭 대조해 주세요. 스캔한 PDF는 이미지로 저장해 올려 주세요.</li>
        </ul>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end"><button className="btn btn-primary" disabled={busy}>{busy ? (isImg ? "글자 인식 중… (수십 초 걸릴 수 있음)" : "읽는 중…") : "파일 읽기"}</button></div>
      </form> : <div className="space-y-4">
        <p className="text-sm text-slate-600">{res.fileName} · {res.kind === "pdf" ? `PDF ${res.pages}쪽` : "이미지(글자 인식)"}{res.years.length > 0 && ` · 재무제표 ${res.years.length}개 연도 인식`}</p>
        {res.masked > 0 && <p className="text-sm text-amber-700">⚠ 주민등록번호로 보이는 숫자 {res.masked}건을 가렸습니다(저장하지 않음).</p>}
        {res.others.length > 0 && <p className="text-sm text-red-600">⚠ 문서에 다른 거래처의 사업자번호가 있습니다: {res.others.map((o) => `${o.name}${o.code ? `(${o.code})` : ""}`).join(", ")}. 올바른 거래처인지 확인해 주세요.</p>}
        {res.bizNos.length > 0 && !res.ownMatch && !res.others.length && <p className="text-sm text-amber-700">⚠ 문서의 사업자번호({res.bizNos.join(", ")})가 이 거래처와 다릅니다.</p>}
        {res.kind === "image" && <p className="text-sm text-amber-700">⚠ 글자 인식 결과입니다. 숫자·이름을 원본과 대조한 뒤 등록해 주세요.</p>}

        {canBooks && res.years.length > 0 && <section className="space-y-2 rounded border border-slate-200 p-3">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={doFs} onChange={(e) => setDoFs(e.target.checked)} />재무제표로 등록 (재무제표 분석)</label>
          {res.warnings.map((w) => <p key={w} className="text-sm text-amber-700">⚠ {w}</p>)}
          {doFs && <FsPreview res={res} pick={pick} setPick={setPick} />}
        </section>}

        {canMemo && <section className="space-y-2 rounded border border-slate-200 p-3">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={doMemo} onChange={(e) => setDoMemo(e.target.checked)} />읽은 글을 메모로 등록</label>
          {doMemo ? <>
            <textarea className="input h-64 font-mono text-xs" value={memo} maxLength={MEMO_MAX} onChange={(e) => setMemo(e.target.value)} aria-label="메모 내용" />
            <p className="text-xs text-slate-500">필요 없는 줄은 지우고 틀린 글자는 고쳐서 등록하세요. {memo.length.toLocaleString()} / {MEMO_MAX.toLocaleString()}자{res.text.length + 60 > MEMO_MAX && " · 글이 길어 뒷부분이 잘렸습니다"}</p>
          </> : <details className="text-sm"><summary className="cursor-pointer text-slate-500">읽은 글 보기</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs">{res.text}</pre></details>}
        </section>}

        {canMemo && (res.masked > 0
          ? <p className="text-sm text-slate-500">원본 파일에 주민등록번호가 있어 첨부파일로 보관하지 않습니다. 필요하면 주민등록번호를 가린 사본을 첨부파일 탭에서 올려 주세요.</p>
          : <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={doFile} onChange={(e) => setDoFile(e.target.checked)} />원본 파일을 첨부파일로 보관 (거래처 화면에서 내려받기)</label>)}

        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-between">
          <button type="button" className="btn" onClick={() => { setRes(null); setFile(null); setErr(""); }}>다른 파일 선택</button>
          <button type="button" className="btn btn-primary" disabled={saving || nothing || (doMemo && !memo.trim())} onClick={save}>{saving ? "등록 중…" : "선택한 내용 등록"}</button>
        </div>
      </div>}
    </Modal>}
  </>;
}
