# 개발 가이드

## 로컬 환경

- GitHub Actions와 같은 Node.js 22를 사용합니다. 모델 서버와 오프라인 평가에는 Python 3.12를 권장합니다.
- `npm ci`로 웹 의존성을 설치하고, [환경 변수 예시](../.env.example)를 `.env.local`로 복사합니다.
- 개발용 Supabase 프로젝트의 URL, anon key, service role key를 설정합니다. 기존 스키마가 필요한 경우 [Supabase 배포 가이드](supabase-deployment.md)의 선행 조건을 확인하세요.
- 로그인 테스트에 사용할 제공자의 클라이언트 ID, secret, callback URL을 설정합니다. 제공자 콘솔에도 템플릿의 localhost callback URL을 등록하세요. [OAuth 설정](domain-migration.md)
- `npm run dev`로 실행합니다. 외부 추론 서버 없이 실행하면 아웃솔 분석 API는 저장소의 ONNX 모델을 사용합니다. 별도 FastAPI 서버에 연결할 때는 `OUTSOLE_MODEL_API_URL`과 양쪽의 동일한 `OUTSOLE_INFERENCE_TOKEN`을 설정하세요.

## 프로젝트 구조

```text
src/
  app/          # 웹 페이지와 Next.js API
  components/   # 공통 UI와 기능별 컴포넌트
  data/         # 러닝화 카탈로그
  lib/          # 인증, 저장소, 추론, 마모 판정
  utils/        # 러닝화 수명 계산 및 추천
public/         # 추천 이미지와 웹 정적 파일
model-server/   # FastAPI 추론 서버, Dockerfile, 서버 테스트
models/         # Vercel 및 Render에서 사용하는 best.onnx
scripts/
  test/         # JavaScript 회귀 테스트
  outsole/      # 오프라인 평가, 데이터 준비, 학습 후보 비교
supabase/
  migrations/  # 순서대로 적용하는 스키마 변경
  rollout/     # 운영 전환에 맞춰 실행하는 수동 SQL
docs/           # 배포 절차, 모델 평가 기록, 제품 데모
```

| 경로 | 용도 |
| --- | --- |
| `/start`, `/steps`, `/steps/preview`, `/login` | 초기 설문, 수명 미리보기, 로그인 |
| `/home`, `/stats`, `/profile` | 선택한 신발의 상태, 설정, 계정 관리 |
| `/shoe`, `/shoe/add` | 신발 기능 진입, 새 신발 추가 |
| `/shoe/recommend`, `/shoe/recommend/result` | 추천 설문과 결과 |
| `/shoe/outsole`, `/shoe/outsole/result` | 밑창 사진 등록과 결과 |
| `/api/user-shoes`, `/api/updateStats` | 신발 목록, 전환, 별칭, 주행 설정 |
| `/api/outsole/analyze`, `/api/outsole/result` | 사진 분석과 최근 결과 조회 |

## PR 회귀 검사

JavaScript 테스트, 모델 서버 Python 테스트, ESLint, Next.js 프로덕션 빌드를 실행합니다. 환경 변수 없이 빌드를 재현할 때는 별도 체크아웃에서 CI와 동일한 가짜 값을 사용하면 됩니다. 실제 연동 검증에는 개발 프로젝트 설정을 사용하세요. [GitHub Actions 설정](../.github/workflows/pr-regression.yml)

```sh
npm test
npm run lint
NEXT_TELEMETRY_DISABLED=1 \
NEXT_PUBLIC_SUPABASE_URL=https://shoeplan-ci.invalid \
NEXT_PUBLIC_SUPABASE_ANON_KEY=ci-placeholder \
SUPABASE_SERVICE_ROLE_KEY=ci-placeholder npm run build

python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r model-server/requirements.txt
python -m unittest discover -s model-server -p 'test_*.py' -v
```

## 오프라인 아웃솔 평가

밑창 앞끝·뒤꿈치 가시성 테스트와 과회내 분류 실험 테스트는 로컬에서 실행할 수 있습니다. 두 테스트는 별도 평가용 의존성을 사용하고 실제 사용자 사진이나 Supabase 연결이 필요하지 않습니다.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r scripts/outsole/requirements.txt
python -m unittest discover -s scripts/outsole -p 'test_*.py' -v
```

실제 평가 데이터와 실험 재현 명령은 [아웃솔 분석 평가 기록](outsole-analysis-evaluation.md)을 참고하세요. 원본 사진과 사진이 포함된 평가 결과는 저장소 밖에 둡니다.

## 배포 파일 확인

Vercel은 [Next.js 출력 추적 설정](../next.config.ts)을 통해 `models/best.onnx`를 아웃솔 분석 함수에 포함합니다. Render는 저장소 루트를 Docker 빌드 컨텍스트로 사용하고 [모델 서버 Dockerfile](../model-server/Dockerfile)에서 같은 모델을 복사합니다.

```sh
docker build -f model-server/Dockerfile -t shoeplan-model .
```
