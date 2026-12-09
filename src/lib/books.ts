// 분개장·재무제표 분석에서 함께 쓰는 계정과목, 재무제표 항목, 재무비율 (서버·화면 공용, 순수 함수)

/** 계정 구분. 순서가 곧 시산표·재무제표 표시 순서입니다. */
export const GROUPS = [
  "유동자산", "비유동자산", "유동부채", "비유동부채", "자본",
  "매출", "매출원가", "판매비와관리비", "영업외수익", "영업외비용", "법인세비용",
] as const;
export type Group = (typeof GROUPS)[number];

/** 차변이 늘어나는(잔액이 차변에 남는) 구분 */
export const DEBIT_GROUPS: Group[] = ["유동자산", "비유동자산", "매출원가", "판매비와관리비", "영업외비용", "법인세비용"];
export const PL_GROUPS: Group[] = ["매출", "매출원가", "판매비와관리비", "영업외수익", "영업외비용", "법인세비용"];

/** 일반기업회계기준(중소기업) 기준의 자주 쓰는 계정과목 */
export const ACCOUNTS: Record<Group, string[]> = {
  유동자산: [
    "현금", "당좌예금", "보통예금", "현금및현금성자산", "정기예금", "정기적금", "예치금", "단기투자자산", "단기매매증권", "단기대여금",
    "외상매출금", "받을어음", "매출채권", "대손충당금", "미수금", "미수수익", "선급금", "선급비용", "선납세금", "부가세대급금", "가지급금", "전도금",
    "상품", "제품", "원재료", "재공품", "저장품", "미착품",
  ],
  비유동자산: [
    "장기성예금", "매도가능증권", "만기보유증권", "장기투자증권", "퇴직보험예치금", "국민연금전환금", "장기대여금", "투자부동산", "토지", "건물", "구축물", "기계장치",
    "차량운반구", "비품", "공구와기구", "시설장치", "건설중인자산", "감가상각누계액", "영업권", "소프트웨어", "개발비",
    "임차보증금", "기타보증금", "전신전화가입권", "회원권",
  ],
  유동부채: [
    "외상매입금", "지급어음", "매입채무", "미지급금", "미지급비용", "예수금", "부가세예수금", "선수금", "선수수익",
    "단기차입금", "가수금", "미지급세금", "미지급법인세", "유동성장기부채",
  ],
  비유동부채: ["장기차입금", "퇴직급여충당부채", "임대보증금", "장기미지급금"],
  자본: [
    "자본금", "주식발행초과금", "자본잉여금", "이익준비금", "법정적립금", "임의적립금", "이월이익잉여금", "미처분이익잉여금",
    "자기주식", "매도가능증권평가이익", "매도가능증권평가손실", "인출금",
  ],
  매출: ["상품매출", "제품매출", "용역매출", "공사수입금", "임대료수입", "매출환입및에누리", "매출할인"],
  매출원가: ["상품매출원가", "제품매출원가", "용역원가", "공사원가"],
  판매비와관리비: [
    "급여", "상여금", "잡급", "퇴직급여", "복리후생비", "여비교통비", "기업업무추진비", "통신비", "수도광열비",
    "전력비", "세금과공과", "감가상각비", "지급임차료", "수선비", "보험료", "차량유지비", "운반비", "교육훈련비",
    "도서인쇄비", "소모품비", "지급수수료", "광고선전비", "대손상각비", "무형자산상각비", "외주용역비", "잡비",
  ],
  영업외수익: [
    "이자수익", "배당금수익", "임대료", "단기매매증권평가이익", "단기매매증권처분이익", "외환차익",
    "외화환산이익", "유형자산처분이익", "잡이익",
  ],
  영업외비용: [
    "이자비용", "외환차손", "외화환산손실", "기부금", "단기매매증권평가손실", "단기매매증권처분손실",
    "유형자산처분손실", "잡손실",
  ],
  법인세비용: ["법인세등"],
};

const GROUP_OF = new Map(GROUPS.flatMap((g) => ACCOUNTS[g].map((a) => [a, g] as const)));
export const groupOf = (account: string): Group | undefined => GROUP_OF.get(account);
export const ALL_ACCOUNTS = GROUPS.flatMap((g) => ACCOUNTS[g]);

const CASH = new Set(["현금", "당좌예금", "보통예금", "현금및현금성자산"]);
const RECEIVABLE = new Set(["외상매출금", "받을어음", "매출채권"]);
const INVENTORY = new Set(["상품", "제품", "원재료", "재공품", "저장품", "미착품"]);

/** 계정 잔액: 차변 성격이면 차변-대변, 아니면 대변-차변 */
export const balanceOf = (group: Group, debit: number, credit: number) =>
  DEBIT_GROUPS.includes(group) ? debit - credit : credit - debit;

/** 금액 입력값 → 정수. "1,234" "-1,234" "(1,234)" 허용. 빈 값은 0, 잘못된 값은 null */
export function parseAmount(v: unknown): number | null {
  const s = String(v ?? "").replace(/[,\s원]/g, "");
  if (!s) return 0;
  const neg = /^\(.*\)$/.test(s);
  const t = neg ? s.slice(1, -1) : s;
  if (!/^-?\d{1,15}$/.test(t)) return null;
  const n = Number(t);
  return neg ? -n : n;
}
export const won = (n: number | null | undefined) => (n == null ? "-" : n.toLocaleString("ko-KR"));

// ── 재무제표 항목 ──
/** 직접 입력하는 항목 (세무사랑 표준재무제표의 금액을 그대로 옮겨 적습니다) */
export const FS_INPUTS = [
  ["currentAssets", "유동자산", "BS"],
  ["cash", "  └ 현금및현금성자산", "BS"],
  ["receivables", "  └ 매출채권", "BS"],
  ["inventory", "  └ 재고자산", "BS"],
  ["nonCurrentAssets", "비유동자산", "BS"],
  ["currentLiab", "유동부채", "BS"],
  ["nonCurrentLiab", "비유동부채", "BS"],
  ["capital", "자본금", "BS"],
  ["sales", "매출액", "PL"],
  ["cogs", "매출원가", "PL"],
  ["sga", "판매비와관리비", "PL"],
  ["nonOpIncome", "영업외수익", "PL"],
  ["nonOpExpense", "영업외비용", "PL"],
  ["interest", "  └ 이자비용", "PL"],
  ["tax", "법인세비용", "PL"],
] as const;
export type FsKey = (typeof FS_INPUTS)[number][0];
export type FsData = Record<FsKey, number>;
export const FS_KEYS = FS_INPUTS.map(([k]) => k) as FsKey[];

export type Fs = FsData & {
  totalAssets: number; totalLiab: number; equity: number;
  grossProfit: number; opIncome: number; preTax: number; netIncome: number;
};
export function computeFs(d: Partial<FsData>): Fs {
  const x = Object.fromEntries(FS_KEYS.map((k) => [k, Number(d[k]) || 0])) as FsData;
  const totalAssets = x.currentAssets + x.nonCurrentAssets, totalLiab = x.currentLiab + x.nonCurrentLiab;
  const grossProfit = x.sales - x.cogs, opIncome = grossProfit - x.sga, preTax = opIncome + x.nonOpIncome - x.nonOpExpense;
  return { ...x, totalAssets, totalLiab, equity: totalAssets - totalLiab, grossProfit, opIncome, preTax, netIncome: preTax - x.tax };
}

/** 화면 표시 순서 (입력 항목 + 계산 항목) */
export const FS_ROWS: { key: keyof Fs; label: string; sum?: boolean; part: "BS" | "PL" }[] = [
  { key: "currentAssets", label: "유동자산", part: "BS" },
  { key: "cash", label: "  현금및현금성자산", part: "BS" },
  { key: "receivables", label: "  매출채권", part: "BS" },
  { key: "inventory", label: "  재고자산", part: "BS" },
  { key: "nonCurrentAssets", label: "비유동자산", part: "BS" },
  { key: "totalAssets", label: "자산총계", sum: true, part: "BS" },
  { key: "currentLiab", label: "유동부채", part: "BS" },
  { key: "nonCurrentLiab", label: "비유동부채", part: "BS" },
  { key: "totalLiab", label: "부채총계", sum: true, part: "BS" },
  { key: "capital", label: "  자본금", part: "BS" },
  { key: "equity", label: "자본총계", sum: true, part: "BS" },
  { key: "sales", label: "매출액", part: "PL" },
  { key: "cogs", label: "매출원가", part: "PL" },
  { key: "grossProfit", label: "매출총이익", sum: true, part: "PL" },
  { key: "sga", label: "판매비와관리비", part: "PL" },
  { key: "opIncome", label: "영업이익", sum: true, part: "PL" },
  { key: "nonOpIncome", label: "영업외수익", part: "PL" },
  { key: "nonOpExpense", label: "영업외비용", part: "PL" },
  { key: "interest", label: "  이자비용", part: "PL" },
  { key: "preTax", label: "법인세차감전순이익", sum: true, part: "PL" },
  { key: "tax", label: "법인세비용", part: "PL" },
  { key: "netIncome", label: "당기순이익", sum: true, part: "PL" },
];

/** 입력값끼리 맞지 않는 부분 (내역이 합계보다 큰 경우 등) */
export function fsWarnings(f: Fs): string[] {
  const w: string[] = [];
  if (f.cash + f.receivables + f.inventory > f.currentAssets) w.push("현금·매출채권·재고자산 합계가 유동자산보다 큽니다.");
  if (f.interest > f.nonOpExpense) w.push("이자비용이 영업외비용보다 큽니다.");
  if (f.totalAssets === 0 && f.sales === 0) w.push("금액이 입력되지 않았습니다.");
  for (const k of ["currentAssets", "nonCurrentAssets", "currentLiab", "nonCurrentLiab", "cash", "receivables", "inventory"] as const)
    if (f[k] < 0) w.push(`${FS_INPUTS.find(([x]) => x === k)![1].replace(/[└s]/g, "")}이(가) 음수(${won(f[k])})입니다. 세부 계정의 반대 잔액을 확인하세요.`);
  if (f.sales > 0 && f.cogs === 0) w.push("매출액은 있는데 매출원가가 0입니다. 서비스업이 아니라면 원가 대체 누락을 확인하세요.");
  return w;
}

// ── 분개장 → 재무제표 집계 ──
export type BookLine = { account: string; debit: number; credit: number; date: string };
/** 재무상태표는 연말까지 누적, 손익계산서는 해당 연도만 집계합니다. */
export function fsFromJournal(lines: BookLine[], year: number): FsData {
  const end = `${year}-12-31`, start = `${year}-01-01`;
  const d = Object.fromEntries(FS_KEYS.map((k) => [k, 0])) as FsData;
  for (const l of lines) {
    const g = groupOf(l.account);
    if (!g || l.date > end) continue;
    const pl = PL_GROUPS.includes(g);
    if (pl && l.date < start) continue;
    const b = balanceOf(g, l.debit, l.credit);
    const key: FsKey | null =
      g === "유동자산" ? "currentAssets" : g === "비유동자산" ? "nonCurrentAssets" : g === "유동부채" ? "currentLiab"
        : g === "비유동부채" ? "nonCurrentLiab" : g === "매출" ? "sales" : g === "매출원가" ? "cogs" : g === "판매비와관리비" ? "sga"
          : g === "영업외수익" ? "nonOpIncome" : g === "영업외비용" ? "nonOpExpense" : g === "법인세비용" ? "tax" : null;
    if (key) d[key] += b;
    if (CASH.has(l.account)) d.cash += b;
    if (RECEIVABLE.has(l.account)) d.receivables += b;
    if (INVENTORY.has(l.account)) d.inventory += b;
    if (l.account === "이자비용") d.interest += b;
    if (l.account === "자본금") d.capital += b;
  }
  return d;
}

// ── 재무비율 ──
export type Judge = "양호" | "보통" | "주의";
type Ratio = {
  key: string; label: string; kind: "안정성" | "수익성" | "활동성" | "성장성"; unit: "%" | "회" | "배";
  formula: string; basis?: string;
  calc: (c: Fs, p?: Fs) => number | null; judge?: (v: number) => Judge;
};
const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);
const growth = (c: number, p?: number) => (p ? ((c - p) / Math.abs(p)) * 100 : null);
const band = (good: number, ok: number, higherBetter = true) => (v: number): Judge =>
  higherBetter ? (v >= good ? "양호" : v >= ok ? "보통" : "주의") : (v <= good ? "양호" : v <= ok ? "보통" : "주의");

export const RATIOS: Ratio[] = [
  { key: "current", label: "유동비율", kind: "안정성", unit: "%", formula: "유동자산 ÷ 유동부채", basis: "200% 이상 양호 · 100% 미만 주의", calc: (c) => (c.currentLiab > 0 ? pct(c.currentAssets, c.currentLiab) : null), judge: band(200, 100) },
  { key: "quick", label: "당좌비율", kind: "안정성", unit: "%", formula: "(유동자산 − 재고자산) ÷ 유동부채", basis: "100% 이상 양호 · 50% 미만 주의", calc: (c) => (c.currentLiab > 0 ? pct(c.currentAssets - c.inventory, c.currentLiab) : null), judge: band(100, 50) },
  { key: "debt", label: "부채비율", kind: "안정성", unit: "%", formula: "부채총계 ÷ 자본총계", basis: "100% 이하 양호 · 200% 초과 주의 · 자본잠식이면 계산 불가", calc: (c) => (c.equity > 0 ? pct(c.totalLiab, c.equity) : null), judge: band(100, 200, false) },
  { key: "equityRatio", label: "자기자본비율", kind: "안정성", unit: "%", formula: "자본총계 ÷ 자산총계", basis: "50% 이상 양호 · 30% 미만 주의", calc: (c) => pct(c.equity, c.totalAssets), judge: band(50, 30) },
  { key: "icr", label: "이자보상배율", kind: "안정성", unit: "배", formula: "영업이익 ÷ 이자비용", basis: "3배 이상 양호 · 1배 미만 주의(영업이익으로 이자를 못 냄)", calc: (c) => (c.interest > 0 ? c.opIncome / c.interest : null), judge: band(3, 1) },
  { key: "gpm", label: "매출총이익률", kind: "수익성", unit: "%", formula: "매출총이익 ÷ 매출액", calc: (c) => pct(c.grossProfit, c.sales) },
  { key: "opm", label: "영업이익률", kind: "수익성", unit: "%", formula: "영업이익 ÷ 매출액", basis: "5% 이상 양호 · 0% 미만(영업손실) 주의", calc: (c) => pct(c.opIncome, c.sales), judge: band(5, 0) },
  { key: "npm", label: "순이익률", kind: "수익성", unit: "%", formula: "당기순이익 ÷ 매출액", basis: "0% 미만(순손실) 주의", calc: (c) => pct(c.netIncome, c.sales), judge: band(3, 0) },
  { key: "roa", label: "총자산이익률(ROA)", kind: "수익성", unit: "%", formula: "당기순이익 ÷ 자산총계", basis: "5% 이상 양호 · 0% 미만 주의", calc: (c) => pct(c.netIncome, c.totalAssets), judge: band(5, 0) },
  { key: "roe", label: "자기자본이익률(ROE)", kind: "수익성", unit: "%", formula: "당기순이익 ÷ 자본총계", basis: "10% 이상 양호 · 0% 미만 주의", calc: (c) => (c.equity > 0 ? pct(c.netIncome, c.equity) : null), judge: band(10, 0) },
  { key: "assetTurn", label: "총자산회전율", kind: "활동성", unit: "회", formula: "매출액 ÷ 자산총계", calc: (c) => (c.totalAssets ? c.sales / c.totalAssets : null) },
  { key: "arTurn", label: "매출채권회전율", kind: "활동성", unit: "회", formula: "매출액 ÷ 매출채권", calc: (c) => (c.receivables > 0 ? c.sales / c.receivables : null) },
  { key: "invTurn", label: "재고자산회전율", kind: "활동성", unit: "회", formula: "매출액 ÷ 재고자산", calc: (c) => (c.inventory > 0 ? c.sales / c.inventory : null) },
  { key: "salesGrowth", label: "매출액증가율", kind: "성장성", unit: "%", formula: "(당기 − 전기) ÷ 전기 매출액", basis: "−10% 미만 주의", calc: (c, p) => growth(c.sales, p?.sales), judge: band(0, -10) },
  { key: "opGrowth", label: "영업이익증가율", kind: "성장성", unit: "%", formula: "(당기 − 전기) ÷ |전기 영업이익|", calc: (c, p) => growth(c.opIncome, p?.opIncome) },
  { key: "assetGrowth", label: "총자산증가율", kind: "성장성", unit: "%", formula: "(당기 − 전기) ÷ 전기 자산총계", calc: (c, p) => growth(c.totalAssets, p?.totalAssets) },
];

export const fmtRatio = (v: number | null, unit: string) =>
  v == null || !Number.isFinite(v) ? "-" : `${v.toLocaleString("ko-KR", { maximumFractionDigits: unit === "%" ? 1 : 2, minimumFractionDigits: unit === "%" ? 1 : 2 })}${unit}`;

/** 연도별로 눈여겨볼 점을 문장으로 정리합니다. */
export function findings(c: Fs, p?: Fs): { level: Judge; text: string }[] {
  const out: { level: Judge; text: string }[] = [];
  if (c.totalAssets === 0 && c.sales === 0) return out;
  if (c.equity < 0) out.push({ level: "주의", text: `완전자본잠식: 자본총계 ${won(c.equity)}원 (부채가 자산보다 많음)` });
  else if (c.capital > 0 && c.equity < c.capital) out.push({ level: "주의", text: `부분자본잠식: 자본총계(${won(c.equity)})가 자본금(${won(c.capital)})보다 적음` });
  if (c.opIncome < 0) out.push({ level: "주의", text: `영업손실 ${won(-c.opIncome)}원` });
  if (c.netIncome < 0) out.push({ level: "주의", text: `당기순손실 ${won(-c.netIncome)}원` });
  for (const r of RATIOS) {
    if (!r.judge || r.kind === "수익성") continue;
    const v = r.calc(c, p);
    if (v != null && Number.isFinite(v) && r.judge(v) === "주의") out.push({ level: "주의", text: `${r.label} ${fmtRatio(v, r.unit)} (${r.basis})` });
  }
  if (!out.length) out.push({ level: "양호", text: "주의할 지표가 없습니다." });
  return out;
}
