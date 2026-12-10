# ShoePlan

러닝화의 누적 주행거리와 아웃솔 마모 패턴을 함께 관리하는 러닝화 케어 서비스입니다.

ShoePlan은 등록한 러닝화의 남은 주행거리와 교체 시점을 안내합니다. 왼쪽과 오른쪽 밑창 사진을 분석해 마모 유형과 러닝화 선택에 참고할 정보를 제공합니다.

[ShoePlan 열기](https://shoeplan.vercel.app)

## 아웃솔 분석 데모

실제 모바일 화면을 캡처한 데모입니다. 로그인 없이 아래에서 흐름을 볼 수 있습니다.

1. **사진 올리기.** 왼쪽과 오른쪽 밑창이 각각 전부 보이도록 한 장씩 올립니다.
2. **결과 확인하기.** 두 장을 분석하면 양쪽의 마모 판정과 모델 신뢰도가 표시되고, 결과는 최근 결과에 저장됩니다.
3. **한쪽만 다시 찍기.** 왼쪽 밑창만 잘린 사진을 올리면 왼쪽에만 재촬영 안내가 표시됩니다. 오른쪽 사진은 그대로 두고 왼쪽만 교체할 수 있습니다.

<img src="docs/demo/outsole-flow.png" alt="왼쪽과 오른쪽 밑창 사진 업로드, 양쪽 분석 결과 확인, 왼쪽 사진만 재촬영 안내 순서로 보여주는 데모" width="390" />

<details>
<summary>단계별 화면 캡처</summary>

<a href="docs/demo/outsole-upload.png"><img src="docs/demo/outsole-upload.png" alt="왼쪽과 오른쪽 밑창 사진을 한 장씩 올린 화면" width="232" /></a>
<a href="docs/demo/outsole-result.png"><img src="docs/demo/outsole-result.png" alt="양쪽 마모 판정과 모델 신뢰도를 나란히 보여주는 결과 화면" width="232" /></a>
<a href="docs/demo/outsole-retake.png"><img src="docs/demo/outsole-retake.png" alt="왼쪽만 다시 찍으라는 안내가 표시되고 오른쪽 사진은 유지된 화면" width="232" /></a>

</details>

## 주요 기능

- 소셜 로그인 기반 사용자 인증
- 러닝화 브랜드, 모델, 사용 기간, 주행거리 등록
- 누적 주행거리 기반 ShoePlan Insight 제공
- 러닝화 추천 결과 및 대체 추천 모델 제공
- 왼발/오른발 아웃솔 이미지 업로드
- YOLO26s 기반 아웃솔 마모 패턴 분석
- 분석 결과 confidence 표시
- 마모 유형별 러닝화 유형 피드백 제공
- Supabase Storage 이미지 저장
- Supabase DB 사용자별 최신 분석 결과 저장
- 카카오 공유 기능

## 아웃솔 분석 클래스

| Class          | Meaning     |
| -------------- | ----------- |
| `inside`       | 과회내      |
| `outside`      | 과회외      |
| `neutral`      | 판별 불가   |
| `insufficient` | 마모 없음   |

모델의 분류 성능, 정상 사진 재촬영률, 잘린 사진 오통과를 어떻게 검증했는지는 [아웃솔 분석 평가 기록](docs/outsole-analysis-evaluation.md)에서 확인할 수 있습니다.

## 서비스 구조

```text
Next.js Web
  -> Next.js API Routes
  -> Render FastAPI Model Server
  -> ONNX Runtime
  -> Supabase DB / Storage
```

- Frontend: Next.js
- Backend API: Next.js API Routes
- Model Server: FastAPI
- Model Runtime: ONNX Runtime
- Database / Storage: Supabase
- Deployment: Vercel, Render

## 기술 스택

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS
- Supabase
- FastAPI
- ONNX Runtime
- Sharp
- Kakao Share SDK

## 프로젝트 구조

```text
src/
  app/
    api/
      outsole/analyze/      # 아웃솔 이미지 분석 API
      updateStats/          # 사용자 러닝화 정보 저장/조회 API
    shoe/
      outsole/              # 아웃솔 업로드 및 결과 페이지
      recommend/            # 러닝화 추천 페이지
    home/                   # ShoePlan Insight 화면
  components/
    common/                 # 공통 UI 컴포넌트
    step-before-login/      # 초기 사용자 정보 입력 단계
    recommend-step/         # 추천 설문 단계
  lib/
    outsoleAnalysis.ts      # 아웃솔 분석 결과 문구 및 타입
    outsoleModel.ts         # 로컬 ONNX 추론 fallback
  utils/
    calculateShoeLife.ts    # 러닝화 수명 계산
    recommendAlgorithm.ts   # 러닝화 추천 로직

model-server/
  app.py                    # FastAPI 모델 서버
  Dockerfile
  requirements.txt

models/
  best.onnx                 # 아웃솔 분석 ONNX 모델
```

## 배포

- 웹 서비스는 Vercel에 배포합니다.
- 모델 추론 서버는 Render에 FastAPI 서버로 배포합니다.
- 학습된 YOLO26s 모델은 ONNX로 변환해 `best.onnx` 형태로 사용합니다.
- OAuth 및 도메인 설정과 배포 후 검증 절차는 [Domain migration guide](docs/domain-migration.md)를 참고하세요.

## 핵심 목표

ShoePlan은 러닝화의 누적 거리만 기록하는 서비스가 아니라, 실제 밑창 마모 패턴을 분석해 러닝화 상태와 러닝 습관을 이해할 수 있도록 돕는 서비스입니다.
