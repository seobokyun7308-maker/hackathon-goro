# 세무 거래처 관리

세무사무소 통합 거래처 및 세무신고 업무관리 시스템
(Next.js · TypeScript · Tailwind CSS · Prisma · Supabase PostgreSQL)

## 처음 설치

```bash
npm install
cp .env.example .env   # Supabase 접속 주소(DATABASE_URL·DIRECT_URL) 입력
npm run db:deploy   # Supabase에 표 만들기
npm run db:seed     # date 폴더의 회사등록 엑셀로 거래처 구축
```

## 실행

```bash
npm run build       # 코드가 바뀌었을 때만
npm start
```

http://localhost:3000 에 처음 접속하면 관리자 계정을 만듭니다.

## 데이터 보관

- 모든 데이터(거래처·신고·첨부파일 본문·엑셀 연동 원본·시스템 백업)는 Supabase DB에 저장합니다. 서버 디스크에는 저장하지 않아 Vercel 같은 서버리스 환경에서도 유지됩니다.
- 예전 SQLite 데이터(`%LOCALAPPDATA%/hackathon-goro/app.db`)를 옮길 때: `npx tsx scripts/sqlite-to-postgres.ts`(확인) → `--apply`(실행). 대상 DB가 비어 있을 때만 실행됩니다.
- `date` 폴더와 엑셀 파일에는 개인정보가 있어 Git에 올리지 않습니다.
- 개인 거래처의 주민등록번호는 DB에 저장하지 않습니다.

## Vercel 배포

- 프로젝트 Settings → Environment Variables에 `DATABASE_URL`(Supabase 트랜잭션 풀러, 6543)을 넣고 다시 배포합니다.
- 표 구조가 바뀌면 배포 전에 로컬에서 `npm run db:deploy`로 Supabase에 먼저 반영합니다.
- Vercel은 요청 하나에 4.5MB까지만 받으므로 첨부·불러오기 파일은 4MB까지입니다.

## 개발

`npm run dev`, `npm run lint`, `npm run typecheck`
DB 구조 변경: `prisma/schema.prisma` 수정 후 `npm run db:migrate`, `npm run db:generate`
