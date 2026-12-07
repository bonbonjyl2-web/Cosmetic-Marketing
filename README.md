# 화장품 마케팅 웹 교재 (한국어 · English · 中文)

Markdown 원고를 다국어 정적 웹사이트로 빌드하여 GitHub Pages에 배포하는 교재 저장소이다.

## 폴더 구조

| 경로 | 역할 |
| --- | --- |
| `content/ko/` | 한국어 원고(기준 언어) |
| `content/en/` | 영어 원고 |
| `content/zh/` | 중국어(간체) 원고 |
| `content/<언어>/index.md` | 홈 화면 소개글(선택 사항) |
| `site.config.json` | 교재 제목·부제, 언어별 UI 문구, 주차 순서 |
| `assets/` | 디자인(CSS)·인터랙션(JS)·파비콘 |
| `src/build.mjs` | 빌드 스크립트 → `_build/html/` |

## 다른 과목 교재 추가 (books/)

`books/<폴더명>/` 에 `site.config.json` 과 `content/<언어>/` 원고를 두면 별도 교재로 빌드되어 `https://bonbonjyl2-web.github.io/Cosmetic-Marketing/<폴더명>/` 에 배포된다. 새 폴더를 만들면 `package.json` 의 `build` 스크립트에 `&& BOOK=<폴더명> node src/build.mjs` 를 추가한다.

| 폴더 | 과목 | 주소 |
| --- | --- | --- |
| (루트) | 화장품 마케팅 | `/Cosmetic-Marketing/` |
| `books/beauty-product-marketing/` | 뷰티상품 마케팅 (회차 파일명 `session01.md` ~ `session10.md`, 한국어·中文) | `/Cosmetic-Marketing/beauty-product-marketing/` |

## 원고 작성 규칙

1. 세 언어의 파일명은 동일하게 유지한다(예: `content/ko/week05.md` ↔ `content/en/week05.md` ↔ `content/zh/week05.md`).
2. 첫 줄의 `# 제목`이 페이지 제목이 되며, 제목 아래 첫 문단은 학습 목표(요약)로 표시된다. 요약을 직접 지정하려면 파일 맨 위에 다음을 둔다.
   ```
   ---
   description: 이 주차의 요약 문장
   ---
   ```
3. 다음 소제목은 자동으로 색상 카드로 표시된다.
   - 한국어: `단위 수업`, `AL 실무 프로젝트`, `AI 적용`
   - English: `Lessons`, `AL Practical Project`, `AI Application`
   - 中文: `单元课程`, `AL 实务项目`, `AI 应用`
4. 콜아웃 상자는 MyST 문법을 그대로 사용한다. 안에 코드 블록을 넣을 때는 바깥 펜스를 백틱 4개로 한다.
   `````
   ````{note} 🤖 AI 프롬프트
   ```text
   프롬프트 내용 (화면에 복사 버튼이 자동으로 붙는다)
   ```
   ````
   `````
   지원 종류: `note`, `tip`, `hint`, `important`, `warning`, `caution`, `attention`, `seealso`, `example`
5. 번역 파일이 없는 주차는 해당 언어 사이트에서 한국어 원문과 "번역 준비 중" 안내가 표시된다.
6. 새 주차를 추가할 때는 `site.config.json`의 `chapters`에 `{ "slug": "week08", "week": 8 }` 형식으로 등록한다.

## 로컬 미리보기

```bash
npm install
```

```bash
npm run dev
```

브라우저에서 `http://localhost:4000/Cosmetic-Marketing/` 을 연다.

## 배포

`main` 브랜치에 push하면 `.github/workflows/deploy.yml`이 `npm run build`를 실행하여 GitHub Pages에 배포한다.
