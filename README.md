# 세무 거래처 관리

세무사무소 통합 거래처 및 세무신고 업무관리 시스템
(Next.js · TypeScript · Tailwind CSS · Prisma · SQLite)

## 처음 설치

```bash
npm install
npm run db:deploy   # DB 만들기
npm run db:seed     # date 폴더의 회사등록 엑셀로 거래처 구축
```

## 실행

```bash
npm run build       # 코드가 바뀌었을 때만
npm start
```

http://localhost:3000 에 처음 접속하면 관리자 계정을 만듭니다.

## 데이터 보관

- DB, 업로드 원본, 백업은 `%LOCALAPPDATA%/hackathon-goro`에 있습니다. `GORO_DATA_DIR` 환경 변수로 바꿀 수 있습니다.
- `date` 폴더와 엑셀 파일에는 개인정보가 있어 Git에 올리지 않습니다.
- 개인 거래처의 주민등록번호는 DB에 저장하지 않습니다.

## 개발

`npm run dev`, `npm run lint`, `npm run typecheck`
DB 구조 변경: `prisma/schema.prisma` 수정 후 `npm run db:migrate`, `npm run db:generate`
