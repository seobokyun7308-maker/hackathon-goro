// 엑셀 열 이름 → 시스템 항목 매칭 사전. [화면 이름, 엑셀에서 쓰이는 이름들]
export type Mapping = Record<string, number>; // 항목 → 엑셀 열 번호
type Fields = Record<string, [string, string[]]>;

export const CLIENT_FIELDS: Fields = {
  code: ["거래처 코드", ["코드", "거래처코드", "회사코드"]],
  name: ["상호명", ["상호", "상호명", "회사명", "거래처명", "법인명", "업체명", "거래처"]],
  bizNo: ["사업자등록번호", ["사업자등록번호", "사업자번호"]],
  corpNo: ["법인등록번호", ["법인등록번호", "주민(법인)등록번호", "법인번호"]],
  ceo: ["대표자명", ["대표자명", "대표자", "성명", "대표자성명"]],
  entity: ["법인/개인", ["구분", "법인개인구분", "사업자구분", "법인/개인"]],
  taxKind: ["과세유형", ["과세유형"]],
  phone: ["전화번호", ["사업장전화번호", "전화번호", "전화"]],
  mobile: ["휴대전화", ["핸드폰번호", "휴대전화", "휴대폰", "휴대폰번호", "핸드폰"]],
  fax: ["팩스", ["사업장팩스번호", "팩스번호", "팩스"]],
  email: ["이메일", ["이메일", "email", "전자우편"]],
  contactName: ["거래처 담당자", ["담당자명", "담당자"]],
  contactPhone: ["담당자 연락처", ["담당자연락처"]],
  zip: ["우편번호", ["사업장우편번호", "우편번호"]],
  address: ["사업장 주소", ["사업장소재지", "사업장주소", "소재지", "주소"]],
  bizType: ["업태", ["업태"]],
  bizItem: ["종목", ["종목"]],
  openDate: ["개업일", ["개업년월일", "개업일", "개업연월일", "개업일자"]],
  closeDate: ["폐업일", ["폐업일", "폐업년월일", "폐업일자"]],
  taxOffice: ["관할세무서", ["사업장관할서", "관할세무서"]],
  ownerGroup: ["동일 대표자 묶음", ["동일대표자묶음"]],
  note: ["비고", ["비고", "메모"]],
};
export const FILING_FIELDS: Fields = {
  bizNo: ["사업자등록번호", ["사업자등록번호", "사업자번호"]],
  name: ["상호명(확인용)", ["상호", "상호명", "거래처명", "회사명"]],
  taxType: ["신고종류", ["신고종류", "세목", "신고세목"]],
  year: ["귀속연도", ["귀속연도", "귀속년도", "사업연도", "연도"]],
  period: ["과세기간", ["과세기간", "귀속월", "귀속연월", "기수", "기간"]],
  kind: ["신고구분/명세서 종류", ["신고구분", "지급명세서종류"]],
  dueDate: ["신고예정일", ["신고예정일", "제출예정일", "신고기한", "예정일"]],
  filedDate: ["신고일", ["신고일", "제출일", "신고일자", "제출일자", "접수일", "접수일시"]],
  status: ["상태", ["신고상태", "진행상태", "제출상태", "상태"]],
  assignee: ["담당자(직원 이름)", ["담당자", "담당자명", "담당직원", "담당세무사"]],
  note: ["비고", ["비고", "메모"]],
};
export const FIELDS = { CLIENT: CLIENT_FIELDS, FILING: FILING_FIELDS };
export type Target = keyof typeof FIELDS;

const EXTRA: Record<string, string> = {
  bookkeeping: "기장 여부", bookkeepStart: "기장 시작일", withholding: "원천세 대상", internalDue: "내부 마감일",
  assigneeId: "담당자", filedDate: "신고일", dueDate: "신고예정일",
};
export const fieldLabel = (f: string) =>
  EXTRA[f] ?? CLIENT_FIELDS[f]?.[0] ?? FILING_FIELDS[f]?.[0] ?? f;
