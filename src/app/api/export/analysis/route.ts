import { audit } from "@/lib/audit";
import { getUser } from "@/lib/auth";
import { computeFs, fmtRatio, FS_ROWS, RATIOS, type FsData } from "@/lib/books";
import { can } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { sheetResponse } from "@/lib/sheet";

export async function GET(req: Request) {
  const u = await getUser();
  if (!u || !can(u.role, "excel.export")) return new Response("권한이 없습니다.", { status: 403 });
  const clientId = Number(new URL(req.url).searchParams.get("client"));
  const c = clientId ? await prisma.client.findFirst({ where: { id: clientId, deletedAt: null }, select: { name: true } }) : null;
  if (!c) return new Response("거래처를 찾을 수 없습니다.", { status: 404 });
  const rows = await prisma.financialStatement.findMany({ where: { clientId }, orderBy: { year: "asc" } });
  const st = rows.map((r) => ({ year: r.year, f: computeFs(JSON.parse(r.data) as FsData) }));
  await audit(u.name, "엑셀 다운로드", "statement", `재무제표 분석 ${st.length}개년`, { clientId });
  return sheetResponse(`재무분석_${c.name}`.replace(/[\/?*[\]:]/g, "").slice(0, 31),
    ["구분", "항목", ...st.map((s) => `${s.year}년`), "계산식 · 판단 기준"],
    [
      ...FS_ROWS.map((r) => [r.part === "BS" ? "재무상태표" : "손익계산서", r.label.trim(), ...st.map((s) => s.f[r.key]), ""]),
      ...RATIOS.map((r) => [`재무비율(${r.kind})`, r.label,
        ...st.map((s) => { const p = st.find((x) => x.year === s.year - 1)?.f; return r.key === "debt" && s.f.equity <= 0 ? "자본잠식" : fmtRatio(r.calc(s.f, p), r.unit); }),
        [r.formula, r.basis].filter(Boolean).join(" / ")]),
    ]);
}
