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

- Google·카카오·네이버 소셜 로그인
- 러닝화 여러 켤레를 등록하고 켤레별 별칭, 누적 주행거리, 남은 예상 수명 관리
- 러닝 유형별 거리 비중을 반영한 수명 추정과 설문 기반 러닝화 추천
- 양쪽 밑창의 마모 분류와 모델 신뢰도 표시, 한쪽 사진만 다시 찍을 수 있는 안내
- 최신 아웃솔 결과 저장, 사진 비공개 보관, 카카오 결과 공유

## 아웃솔 분석 클래스

| Class          | Meaning     |
| -------------- | ----------- |
| `inside`       | 과회내      |
| `outside`      | 과회외      |
| `neutral`      | 판별 불가   |
| `insufficient` | 마모 없음   |

모델의 분류 성능, 정상 사진 재촬영률, 잘린 사진 오통과를 어떻게 검증했는지는 [아웃솔 분석 평가 기록](docs/outsole-analysis-evaluation.md)에서 확인할 수 있습니다.

## 로컬에서 실행하기

Node.js 22에서 아래 명령을 실행하세요. 개발용 Supabase 및 소셜 로그인 설정은 [개발 가이드](docs/development.md)에서 확인할 수 있습니다.

```sh
npm ci
cp .env.example .env.local
# Fill in the development credentials in .env.local.
npm run dev
```

[http://localhost:3000](http://localhost:3000)에서 앱을 열 수 있습니다.

## 개발 및 배포 문서

웹은 Next.js·TypeScript·Tailwind CSS로 구현하고 Vercel에 배포합니다. Render에서 FastAPI·ONNX Runtime으로 아웃솔 모델을 실행하며, 계정 데이터와 사진은 Supabase에서 관리합니다.

- [프로젝트 구조, 환경 변수, 테스트](docs/development.md)
- [Supabase 배포 및 마이그레이션 검증](docs/supabase-deployment.md)
- [OAuth 및 도메인 배포 설정](docs/domain-migration.md)
