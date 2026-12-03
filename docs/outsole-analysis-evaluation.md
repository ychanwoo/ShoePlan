# Outsole analysis evaluation

The app decodes and orients each photo once, checks image quality, and prepares the same padded RGB pixels for Node and FastAPI. The app evaluates the photo at two scales and uses the same decision function for both runtimes. It checks the quality of the photo, the predicted box against the true photo bounds, and the margin between classes. Wider detections require agreement between the two scales. A rejected submission returns the affected side or sides and leaves the previous analysis and photo records intact. The model weights and database schema are unchanged.

The thresholds are provisional. The result page and Kakao share text use the four ShoePlan labels: 과회내 (`inside`), 과회외 (`outside`), 판별 불가 (`neutral`), and 마모 없음 (`insufficient`). The app separately displays 재촬영 필요 when it cannot use the submitted photo. The detection score is retained internally for evaluation and compatibility with existing records.

## Run locally

Start the Python service with the repository model and its pinned dependencies.

```sh
python -m pip install -r model-server/requirements.txt
python -m uvicorn --app-dir model-server app:app --host 127.0.0.1 --port 8120
```

From the repository root, run the invalid-input smoke cases and the labeled ShoePlan evaluation. The evaluator compares the baseline at `766184e`, the previous single-scale decision, and the current code. The `singleScale` rows record the top class and the first reason for a retake. With `--model-server`, it also compares the legacy and current FastAPI paths. It sends evaluation photos only to a loopback server.

```sh
node scripts/evaluate-outsole.mjs --model-server http://127.0.0.1:8120
node scripts/evaluate-outsole.mjs --yolo "$DATASET_DIR" --model-server http://127.0.0.1:8120
node scripts/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" --include-truncated --include-edge-crops --model-server http://127.0.0.1:8120
```

Set `DATASET_DIR` to the extracted ShoePlan v5 YOLO26 export and `CROPS_DIR` to its corresponding `data_crop` directory. Use `--split tuning` for the validation split. The evaluator groups left and right images by shoe ID and excludes IDs already present in training or tuning from the test split. Source crops are a second representation of the same held-out shoes. `--include-truncated` adds a deterministic negative sample by cutting each selected photo approximately in half along its longer axis. `--include-edge-crops` adds versions with one fifth removed from either end. The evaluator reports coverage, invalid-photo acceptance, a confusion matrix, precision and recall, and runtime disagreements.

For a separate dataset, use `--dataset path/to/manifest.json` with an array of records. Each record needs a photo `path` relative to the manifest, the shoe-pair `group`, a `split` of `tuning` or `test`, and an `expected` label of `inside`, `insufficient`, `neutral`, `outside`, or `unknown` for an invalid or ambiguous photo. Use `valid` for a suitable photo with no agreed wear label. These photos count toward coverage only. Keep source photos and reports with private identifiers outside Git.

## Earlier two-scale comparison

The ShoePlan export has overlapping shoe IDs across its original splits. Excluding IDs present in training or validation left 38 test photos from 21 shoe groups. The export and source-crop rows represent the same test shoes. These photos were reused to compare changes on the same inputs.

On the source crops, the previous single-scale model's top class matched 21 labels. The previous decision rejected 6 of those detections below the 0.50 score cutoff and 5 whose boxes entered the four-pixel margin. Separately, all eight correct legacy FastAPI crop results lost by the previous decision became retakes. The updated decision uses the 0.30 score floor for elongated detections and looks at a smaller view in addition to the full-size view. Both views retain the source photo's real boundaries. A wider detection needs the same class on both views, each with a score of at least 0.40 and one at least 0.50.

| Sample | Measure | Legacy FastAPI | Single scale | Two scales |
| --- | --- | ---: | ---: | ---: |
| Blank inputs and catalog side views | Unsuitable photos given a wear label | 4/10 | 0/10 | 0/10 |
| Artificially truncated source crops | Unsuitable photos given a wear label | 6/13 | 0/13 | 0/13 |
| YOLO test export | Photos given a wear label | 33/38 | 28/38 | 35/38 |
| YOLO test export | Photos classified correctly | 23/38 | 16/38 | 22/38 |
| Source crops from the test shoes | Photos given a wear label | 31/38 | 15/38 | 21/38 |
| Source crops from the test shoes | Photos classified correctly | 18/38 | 10/38 | 13/38 |

Node and FastAPI agreed on all 99 outcomes. Six photos were rejected by the shared image checks before inference, and the other 93 were inferred in both runtimes.

Source-crop recall in that comparison was 2/10 for 과회내, 0/10 for 마모 없음, 7/10 for 판별 불가, and 4/8 for 과회외. Reconfirm coverage and recall on newly labeled, representative phone photos before removing the beta label.

## Review of the no-wear class

All 10 no-wear samples in the held-out set were labeled with YOLO class 1 (`insufficient`). They represent five pairs of shoes. The exported annotation boxes occupy about 95–99% of the image height. A visual comparison of the source crops and their annotated exports showed very little space at the toe and heel on the source crops. The detector sometimes extends its box a few pixels past the photo even when the sole is visible.

The close-up rule applies when the regular decision would request a retake, both scales predict no wear, and their boxes overlap by at least 85% in the original photo coordinates. Each box must have at least 96% of its area inside the photo, and a box may extend past a side by no more than 2% of the photo’s longest side. Both ends of the box must stay inside the photo along its longer axis. Both detections must pass the usual size and class-margin checks. This preserves retakes when either view lacks clear support.

| Sample | Measure | Before close-up rule | After close-up rule |
| --- | --- | ---: | ---: |
| Source crops labeled 마모 없음 | Correct predictions | 0/10 | 5/10 |
| YOLO test export labeled 마모 없음 | Correct predictions | 8/10 | 8/10 |
| All four classes on the source crops | Correct predictions | 13/38 | 18/38 |
| Blank inputs and catalog side views | Unsuitable photos given a wear label | 0/10 | 0/10 |
| Source crops with approximately half removed | Unsuitable photos given a wear label | 0/13 | 0/13 |
| Source crops with one fifth removed at an end | Unsuitable photos given a wear label | 4/26 | 4/26 |

The four accepted end crops were the same before and after the change. An initial version of the close-up rule admitted one additional end crop. Requiring the toe and heel to fit at both scales prevented that regression. The results reuse the five pairs already reviewed during diagnosis. They show the effect of the decision change on those photos and do not estimate production accuracy.

## Beta rollout

1. Deploy the model service on Render first. Check `GET /health` for `batchInputContract: "rgb-batch-v1"` and record `modelSha256`. The repository weights used for this evaluation have SHA-256 `9163101cf57b14681cee86d3a8bfac4a6a912b3b6861ff3f21c6128de88f7926`.
2. Confirm `POST /predict/rgb-batch-v1` returns four model outputs for a two-photo submission. Measure the first request after model startup and a subsequent warm request. `/predict/rgb-v1` and multipart `/predict` remain available during the transition.
3. Deploy the Vercel release after the Render checks pass. If merging to the production branch triggers deployment, finish the Render checks before merging or hold the Vercel production release. Verify a retake, a successful no-wear submission, and access to a previously stored result using a designated account. Confirm the beta label on the upload and result screens. A Vercel rollback can still use the legacy endpoint.
