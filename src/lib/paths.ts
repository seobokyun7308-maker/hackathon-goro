import { homedir, tmpdir } from "node:os";
import path from "node:path";

// 데이터(거래처·신고·첨부파일·백업)는 모두 Supabase(PostgreSQL)에 저장합니다. 서버 디스크에는 아무것도 보관하지 않습니다.
// 여기 폴더는 지워져도 되는 캐시(글자 인식 언어 데이터) 전용입니다.
// Vercel 같은 서버리스 환경은 /tmp만 쓸 수 있고 홈 폴더가 없으므로, 모듈을 불러올 때 폴더를 만들지 않고 쓰는 곳에서 만듭니다.
export const CACHE_DIR =
  process.env.GORO_CACHE_DIR ??
  (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? path.join(tmpdir(), "hackathon-goro")
    : path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), ".local", "share"), "hackathon-goro"));
