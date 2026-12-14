# Outsole analysis evaluation

The app decodes and orients each photo once, checks image quality, and prepares the same padded RGB pixels for Node and FastAPI. The app evaluates the photo at two scales and uses the same decision function for both runtimes. It checks the quality of the photo, the predicted box against the true photo bounds, and the margin between classes. Wider detections require agreement between the two scales. A rejected submission returns the affected side or sides and leaves the previous analysis and photo records intact. The model weights and database schema are unchanged.

The thresholds are provisional. The result page and Kakao share text use the four ShoePlan labels: 과회내 (`inside`), 과회외 (`outside`), 판별 불가 (`neutral`), and 마모 없음 (`insufficient`). The app separately displays 재촬영 필요 when it cannot use the submitted photo. The detection score is retained internally for evaluation and compatibility with existing records.

## Run locally

For the two offline Python unit suites, see [development setup](development.md#오프라인-아웃솔-평가).

Start the Python service with the repository model and its pinned dependencies.

```sh
python -m pip install -r model-server/requirements.txt
export OUTSOLE_INFERENCE_TOKEN="$(openssl rand -hex 32)"
python -m uvicorn --app-dir model-server app:app --host 127.0.0.1 --port 8120 --no-access-log &
```

From the repository root, run the invalid-input smoke cases and the labeled ShoePlan evaluation. The evaluator compares the baseline at `766184e`, the previous single-scale decision, and the current code. The `singleScale` rows record the top class and the first reason for a retake. With `--model-server`, it also compares the legacy and current FastAPI paths. It sends evaluation photos only to a loopback server.

```sh
node scripts/outsole/evaluate-outsole.mjs --model-server http://127.0.0.1:8120
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --model-server http://127.0.0.1:8120
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" --include-truncated --include-edge-crops --model-server http://127.0.0.1:8120
```

Set `DATASET_DIR` to the extracted ShoePlan v5 YOLO26 export and `CROPS_DIR` to its corresponding `data_crop` directory. Use `--split tuning` for the validation split. The evaluator groups left and right images by shoe ID and excludes IDs already present in training or tuning from the test split. Source crops are a second representation of the same held-out shoes. `--include-truncated` adds a deterministic negative sample by cutting each selected photo approximately in half along its longer axis. `--include-edge-crops` adds versions with one fifth removed from either end. The evaluator reports coverage, invalid-photo acceptance, a confusion matrix, precision and recall, and runtime disagreements.

For a separate dataset, use `--dataset path/to/manifest.json` with an array of records. Each record needs a photo `path` relative to the manifest, the shoe-pair `group`, a `split` of `tuning` or `test`, and an `expected` label of `inside`, `insufficient`, `neutral`, `outside`, or `unknown` for an invalid or ambiguous photo. Use `valid` for a suitable photo with no agreed wear label. These photos count toward coverage only. Keep source photos and reports with private identifiers outside Git.

## Baseline and photo orientation

Run the comparison on the YOLO export and then on the corresponding source crops. Exported images and crops are two views of the same shoes. Record them separately. Leave the JSON reports outside Git.

```sh
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --orientation > /tmp/outsole-export.json
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" --orientation \
  --include-truncated --include-edge-crops > /tmp/outsole-crops.json
```

Use `after` as the current model's baseline. Each orientation report includes the model SHA-256, split and image representation. Compare `orientation.invalidAcceptanceByCase` to track edge crops separately from more heavily truncated photos. The `orientation.rotated` section uses the same labels and evaluation split after applying EXIF orientation and rotating the resulting pixels by 180°. The rotation is encoded as PNG to avoid additional lossy compression. `orientation.rotationComparison` records corrected and regressed labels and changes between predictions. `unknown` in predictions means retake, while `neutral` is the named 판별 불가 class. Neither image rotation nor a slot swap changes the photo's ground-truth label.

`orientation.swappedSlots` uses complete left/right pairs with an unambiguous label and one image per side. It projects the same per-photo results onto the opposite slots, matching the current API's per-photo classification and slot-based attribution. The slot accuracy denominator covers only pairs that yield two results, since the API saves neither side if either photo requests a retake. See the API test for direct coverage of the model response, stored photo, and retake message being assigned to the submitted slot. Pairs with the same ground-truth label can show identical class accuracy after a swap even though the photos move to the wrong slots.

### Results on the existing labeled set

The original YOLO test split has 40 photos. Excluding two shoe groups also present in training or validation leaves 38 photos from 21 groups. Both representations below use the same shoe groups and the same ONNX file. These photos have been reused for evaluation, so the numbers describe this set.

| Measure | Export | Export rotated 180° | Source crops | Source crops rotated 180° |
| --- | ---: | ---: | ---: | ---: |
| Correct wear label | 22/38 | 20/38 | 18/38 | 15/38 |
| 과회내 correct | 1/10 | 2/10 | 2/10 | 2/10 |
| 과회외 correct | 6/8 | 3/8 | 4/8 | 4/8 |
| 판별 불가 correct | 7/10 | 8/10 | 7/10 | 8/10 |
| 마모 없음 correct | 8/10 | 7/10 | 5/10 | 1/10 |
| Labeled photos sent to retake | 3/38 | 3/38 | 12/38 | 14/38 |
| 과회내 predicted as 과회외 | 2/10 | 2/10 | 2/10 | 1/10 |
| 과회외 predicted as 과회내 | 1/8 | 1/8 | 0/8 | 0/8 |
| Incorrectly accepted, about half removed | — | — | 0/13 | 0/13 |
| Incorrectly accepted, one fifth removed at either end | — | — | 4/26 | 8/26 |

On the source crops, 10 of 38 labeled photos changed prediction after rotation. Of the two original 과회내 → 과회외 crop errors, one stayed 과회외 and one requested a retake. Neither became a correct prediction. Blank photos and catalog side views were rejected in all 10 original smoke cases.

There are 17 complete pairs in each representation. All complete pairs share a ground-truth class across their two sides, so swapping the slots leaves the class accuracy unchanged on this set. Two results were available for 15/17 export pairs and 10/17 source-crop pairs in either order. Physical-side attribution still follows the submitted slot. A local API run submitted each of the 17 source-crop pairs in both orders (34 requests), with the actual ONNX model and in-memory authentication and storage fixtures. Each order returned two results for 10 pairs, a one-side retake for four pairs, and two retakes for three pairs. Swapping the uploads moved the corresponding results and photos on successful requests and moved the retake to the opposite slot on every one-side retake.

A uniform 180° rotation hurts overall accuracy on both representations and doubles the number of accepted edge crops in this comparison. Use the baseline to evaluate any orientation correction or side-detection candidate before changing app behavior.

## Conditional orientation experiment

The experiment checks whether a photo shows an isolated sole against a reasonably uniform background. A connected silhouette must fit inside the frame and have an elongated shape with a narrower waist. The top and bottom widths must give the same toe-versus-heel decision at both foreground thresholds. The candidate rotates a photo by 180° only when both thresholds identify the toe at the bottom. The experiment uses the same ONNX weights, preprocessing and wear decision as the baseline.

For this experiment, visually mark the existing images `toeUp`, `toeDown`, `sideways` or `uncertain` in a separate JSON object keyed by the evaluator's shoe-side name (for example, `"inside01_L": "toeUp"`). These labels describe the photographed orientation only. The wear labels still come from the YOLO export. Use a separate orientation manifest per input representation if orientations differ. Review the validation split for tuning and keep final evaluation shoes separate. Store the manifests and JSON reports locally outside Git.

```sh
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" \
  --conditional-orientation --orientation-labels "$TEST_LABELS" > /tmp/orientation-export.json
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" \
  --conditional-orientation --orientation-labels "$TEST_LABELS" \
  --include-truncated --include-edge-crops > /tmp/orientation-crops.json
node scripts/outsole/evaluate-outsole.mjs --conditional-orientation > /tmp/orientation-smoke.json
```

The test includes 38 photos from 21 shoe groups. The visual review identified 33 toe-up photos, four toe-down photos and one sideways photo in each representation. For each of the 37 vertical photos, the comparison uses the original and a lossless 180° variant so that every shoe-side appears once in each physical orientation. The sideways photo and its rotated counterpart are reported separately. Each invalid image also appears in both directions.

| Measure | Baseline | Conditional candidate |
| --- | ---: | ---: |
| Upright YOLO export, correct wear label | 22/37 | 22/37 |
| Upside-down YOLO export, correct wear label | 18/37 | 18/37 |
| Upright source crops, correct wear label | 17/37 | 17/37 |
| Upside-down source crops, correct wear label | 14/37 | 14/37 |
| Upright source crops sent to retake | 12/37 | 12/37 |
| Upside-down source crops sent to retake | 14/37 | 14/37 |
| Accepted with about half the sole removed | 0/26 | 0/26 |
| Accepted with one fifth removed at either end | 12/52 | 12/52 |
| Accepted blank or catalog side-view cases | 2/20 | 2/20 |

The 12 accepted edge crops comprise 4/26 original cases and 8/26 rotated cases. On upright source crops the class results were 2/10 과회내, 3/7 과회외, 7/10 판별 불가, and 5/10 마모 없음. The upside-down results were 2/10, 3/7, 8/10, and 1/10 respectively. In both pipelines, the source crops had two 과회내 → 과회외 errors upright and one upside down, with no 과회외 → 과회내 errors.

For eight warm two-photo requests per representation on the local CPU, the median changed from 374 to 383 ms on source crops and from 697 to about 750 ms on the YOLO export. The two evaluations ran concurrently, so these are local timing observations. The candidate did not perform a rotation in these requests.

The candidate abstained on all test photos and variants. The candidate also abstained on all 62 YOLO export views and 60 crop views from the separate validation split. The shape rules work on the controlled silhouette fixture, but busy backgrounds, a second shoe at the edge, and tightly framed soles leave too little reliable foreground to use this candidate. Keep the current pipeline. The paired upright and upside-down results show what a reliable direction cue could recover on these shoes. Evaluate a direction cue that can locate the toe and heel on cluttered or tightly framed soles before changing the wear model or enabling a production correction.

## Inward-wear error analysis

Replay the upright inward-wear cases using the visual orientation manifest from the conditional experiment. The existing YOLO annotations supply the wear label. This offline report exposes both scales' top score per class and the current scorer's per-view decision. It intentionally skips the historical comparison. Run it once with source crops and again without `--crops` to compare the corresponding YOLO images. Keep the per-image JSON and review notes outside Git.

```sh
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" \
  --trace-inside --orientation-labels "$TEST_LABELS" > /tmp/inward-source-crops.json
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" \
  --trace-inside --orientation-labels "$TEST_LABELS" > /tmp/inward-yolo-export.json
```

| Stage that determined the source-crop result | Cases | What the trace showed |
| --- | ---: | --- |
| The model favored another class that passed the rules | 5 | Three became 판별 불가 and two became 과회외. One outward call was sensitive to framing and scale. The other stayed outward across both scales and both representations. |
| Detection gates requested a retake | 2 | The stronger detections were outward and too close to or beyond the photo boundary. The corresponding YOLO images classified as 판별 불가 and 과회외. |
| Photo preparation requested a retake | 1 | The crop's shorter side was 124 px, below the 128 px minimum. Its larger YOLO counterpart passed preparation but classified as 판별 불가. |
| Correctly classified | 2 | Both scales favored inward wear. |

Across the seven missed crops that reached inference, the highest inward score was **0.033**. The current minimum score is **0.30**. The two boundary retakes did not hide a usable inward prediction. The paired YOLO representations also produced only 2/10 correct. The source photos were visually compared where available, with no wear labels changed.

The next candidate should be a targeted retraining experiment. Keep the current geometry and photo-quality rules fixed for a weight-only comparison. Prioritize valid inward-wear images with visually confirmed labels in the training split and review ambiguous training examples separately. Keep the inspected shoe groups available for regression, and use a separate, untouched set of shoe groups for any deployment decision. Report per-class recall, inward/outward mixups, valid-photo retakes, and invalid-photo acceptance by crop type.

## Shoe-group split and retraining

Build training and validation inputs from the existing YOLO export, using the shoe ID for every side and augmented variant. Exclude shoe IDs present in more than one of the original splits. The split script checks for byte-identical exported images across the resulting splits, copies existing label files without editing them, and writes a receipt outside the repository.

| Split | Shoe groups | Images after group exclusions |
| --- | ---: | ---: |
| Training | 277 | 1,102 before sampling, 704 sampled entries |
| Validation | 15 | 29 |
| Regression test | 21 | 38 |

Three overlapping shoe IDs were excluded. Training samples one existing variant per side for the other categories and up to three per inward-wear side, repeating the selected inward examples once. The 704 entries include 204 inward-wear entries. The 38 test photos were already used for earlier diagnosis. Six additional labeled crops from three groups outside the available export are reported separately. They lack a no-wear example, and the older checkpoint only identifies its training manifest as `/content/data.yaml`, so prior exposure to these three groups could not be verified. Use them as a supplementary check.

This experiment fine-tunes the detection head from the existing `best-v4.pt` checkpoint for four epochs. Training uses 384 px inputs. The export uses the app's existing 768 px FP32 input, one image per call, 300 detections, and the original class order. The recorded run used Apple MPS locally. The training script also supports CUDA for a Colab runtime. Keep the photos, checkpoints, and per-image reports outside Git.

```sh
python scripts/outsole/prepare-outsole-retraining.py --yolo "$DATASET_DIR" --crops "$CROPS_DIR" \
  --output "$EXPERIMENT/dataset"
python -m pip install 'ultralytics==8.4.72' 'onnx>=1.16,<2'
python scripts/outsole/train-outsole-candidate.py --data "$EXPERIMENT/dataset/data.yaml" \
  --checkpoint "$STARTING_CHECKPOINT" --output "$EXPERIMENT/candidate"
node scripts/outsole/compare-outsole-weights.mjs --baseline models/best.onnx \
  --candidate "$EXPERIMENT/candidate/candidate.onnx" --yolo "$DATASET_DIR" --crops "$CROPS_DIR" \
  --extra "$EXPERIMENT/dataset/extra-crops.json" --output "$EXPERIMENT/comparison"
```

The comparison validates both ONNX input/output contracts and evaluates the same images through the unchanged two-scale Node pipeline. It reports per-class predictions, inward/outward mixups, retakes, false acceptance by crop type, and median local warm CPU time on the same complete pairs.

### First candidate results

| Measure | Current model | Retrained candidate |
| --- | ---: | ---: |
| Source crops, correct wear label | 18/38 | 17/38 |
| Source crops, 과회내 correct (original orientation) | 2/10 | 1/10 |
| Upright 과회내 cases from the prior diagnosis | 2/10 | 2/10 |
| Source crops, 과회외 correct | 4/8 | 6/8 |
| Source crops, 판별 불가 correct | 7/10 | 7/10 |
| Source crops, 마모 없음 correct | 5/10 | 3/10 |
| Source crops, valid photos sent to retake | 12/38 | 16/38 |
| Source crops, 과회내 → 과회외 / 과회외 → 과회내 | 2 / 0 | 2 / 0 |
| Edge crops given a wear label | 4/26 | 10/26 |
| Heavily truncated photos given a wear label | 0/13 | 1/13 |
| Blank or catalog side-view photos given a wear label | 0/10 | 0/10 |
| YOLO export, correct wear label | 22/38 | 21/38 |
| YOLO export, 과회내 correct | 1/10 | 2/10 |
| YOLO export, 과회외 correct | 6/8 | 6/8 |
| YOLO export, 판별 불가 correct | 7/10 | 7/10 |
| YOLO export, 마모 없음 correct | 8/10 | 6/10 |
| YOLO export, valid photos sent to retake | 3/38 | 9/38 |
| YOLO export, 과회내 → 과회외 / 과회외 → 과회내 | 2 / 1 | 1 / 1 |
| Extra crops, correct wear label | 2/6 | 2/6 |
| Extra crops, 과회내 correct | 0/2 | 0/2 |

For eight complete pairs per representation, the warm local CPU median changed from 337 to 326 ms on source crops and from 376 to 403 ms on YOLO exports. These are local measurements, and this set is too small to establish a latency improvement. All 38 original source crops, their corresponding YOLO images, and the generated negatives were matched between runs.

Keep the current model. The candidate's small inward-wear improvement on exported images did not carry over to source crops or the extra crops, while crop rejection and no-wear recall regressed. The candidate newly accepted seven previously rejected crops. Four gained an eligible detection at one scale, and three gained eligible detections at both scales. In one case an outward-wear box moved from 5.1 px beyond the photo edge to 4.8 px inside it, clearing the 4 px margin while the sole was still clipped. Preserve the split and evaluate photo completeness separately from wear classification before choosing the next training change. A broader independent test set is still needed before deciding to replace the production checkpoint.

## Clipped outsole ends

The first retrained candidate newly accepted seven truncated photos. Four gained an eligible detection at one scale and three gained eligible detections at both scales. A subset moved the predicted box entirely inside the frame, so box geometry cannot identify every truncated sole. The current fix handles the case in which one qualified view shows a shoe end outside the photo and the other view treats the same sole as in frame.

The check runs on the existing two model outputs. It looks for two detections that agree on the class with at least 70% box IoU in photo coordinates. It requests a retake if either box extends past a long-axis end of the photo by at least 0.3% of that axis. During verification, a strict zero-overhang version also reclassified a complete YOLO export because one detection drifted roughly half a pixel beyond an edge; the 0.3% tolerance preserved that result. Side overhang alone does not trigger the new retake, preserving the existing closely framed no-wear cases. The check adds no inference calls.

For development, 48 source crops from training-only shoe groups provided 64 examples with one fifth removed from either end and 32 with about half removed. Replaying both rules on the same detections reduced edge-crop false acceptance from 23/64 to 16/64. Accepted complete photos remained 34/48 and half-crop false acceptance remained 1/32. The regression photos below are from different shoe groups, and the first regression run informed the small-overhang tolerance.

```sh
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" \
  --benchmark-weights --compare-clipping ba1ba06 --include-truncated --include-edge-crops
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --benchmark-weights --compare-clipping ba1ba06
node scripts/outsole/evaluate-outsole.mjs --benchmark-weights --compare-clipping ba1ba06
```

| Regression measure | Previous rule | New rule |
| --- | ---: | ---: |
| Edge crops given a wear label | 4/26 | 2/26 |
| Heavily truncated photos given a wear label | 0/13 | 0/13 |
| Blank or catalog side views given a wear label | 0/10 | 0/10 |
| Source-crop retakes on labeled photos | 12/38 | 12/38 |
| Source-crop correct wear label | 18/38 | 18/38 |
| YOLO export retakes on labeled photos | 3/38 | 3/38 |
| YOLO export correct wear label | 22/38 | 22/38 |

All valid predictions and scores matched their prior values on both representations. Source-crop class recalls were 2/10 과회내, 4/8 과회외, 7/10 판별 불가, and 5/10 마모 없음 in both runs. Warm two-photo CPU medians were 315 and 317 ms across the same eight local pairs; this small sample does not establish a latency change.

The API regression uses the real batch classifier and in-memory storage with a previous result. It verifies HTTP 422 with only the affected slot and no write. A separate local mobile Chrome run used real photos and the current ONNX model, showing the correct left- and right-side retake prompts, retaining the unaffected preview, and successfully saving after replacing only the clipped photo. Two edge crops still pass because both predicted boxes remain inside the photo.

## Clipped ends with both detection boxes in frame

앞끝과 뒤꿈치를 잘라 만든 사진 26장 중 4장이 처음에 통과했다. [탐지 박스 검사](https://github.com/ychanwoo/ShoePlan/pull/179)로 2건을 걸러냈고, 남은 두 장은 박스가 사진 안에 들어와도 실제 밑창이 잘려 있었다. [원본 픽셀 검사](https://github.com/ychanwoo/ShoePlan/pull/181)를 추가해 두 장도 걸러냈다. 정상 사진 재촬영은 12/38로 유지됐다. 이 사례들을 보며 규칙을 조정했으므로 별도 검증 세트의 오통과 5/20도 함께 보고한다. [판정 코드](../src/lib/outsoleDecision.ts) · [이슈 #178](https://github.com/ychanwoo/ShoePlan/issues/178) · [이슈 #180](https://github.com/ychanwoo/ShoePlan/issues/180)

Two edge crops still passed the preceding fix because both detections fit inside the photo. In the paired review, one crop lost the toe end and the other lost the heel end. The original versions showed both ends. The remaining defect was in photo completeness even though the detector supplied a wear result.

The new check uses the original photo pixels after EXIF orientation, excluding model letterboxing. It runs only when the two qualified, in-frame detections agree on the wear class, overlap by at least 70% IoU in photo coordinates, and a detected end is within 1.5% of the photo edge. It requests a retake if at least eight of fifteen samples across the sole continue from the edge into the photo and contrast with both flanks. A flat white flank can be padding from a prior resize, so its contrast alone does not trigger a retake. The two inference calls per photo and model weights are unchanged.

Initial settings were explored on the existing training-only shoe groups. The first pixel rule triggered four additional retakes in the YOLO regression export, including true no-wear photos. A white-padding check and a bound on the flank sample removed those regressions. Because these cases informed the final rule, the regression set shows replay behavior. The separately checked validation crops below were not used to choose the final rule.

```sh
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" \
  --benchmark-weights --compare-clipping e4f6482 --include-truncated --include-edge-crops
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --benchmark-weights --compare-clipping e4f6482
node scripts/outsole/evaluate-outsole.mjs --yolo "$DATASET_DIR" --crops "$CROPS_DIR" --split tuning \
  --benchmark-weights --compare-clipping e4f6482 --include-truncated --include-edge-crops
node scripts/outsole/evaluate-outsole.mjs --benchmark-weights --compare-clipping e4f6482
```

| Measure | Prior rule | Pixel completeness check |
| --- | ---: | ---: |
| Regression edge crops given a wear label | 2/26 | 0/26 |
| Regression heavily truncated photos given a wear label | 0/13 | 0/13 |
| Regression source-crop retakes | 12/38 | 12/38 |
| Regression source-crop correct wear label | 18/38 | 18/38 |
| Regression YOLO-export retakes | 3/38 | 3/38 |
| Regression YOLO-export correct wear label | 22/38 | 22/38 |
| Separate validation crop retakes | 8/30 | 8/30 |
| Separate validation correct wear label | 14/30 | 14/30 |
| Separate validation edge-crop false acceptance | 5/20 | 5/20 |
| Separate validation heavily truncated false acceptance | 0/10 | 0/10 |
| Blank photos or catalog side views given a wear label | 0/10 | 0/10 |

Every labeled prediction and score was unchanged in these comparisons. On the regression source crops, the per-class correct counts remained 2/10 과회내, 4/8 과회외, 7/10 판별 불가, and 5/10 마모 없음. One validation sample has no source crop in the local dataset and was skipped by the existing evaluator. The median warm local CPU time on eight matched two-photo requests was 368 ms before and 349 ms after. This small measurement does not establish a speed gain.

The batch route regression checks that a clipped upload with two in-frame boxes returns HTTP 422 for only the affected slot and makes no storage write. Local mobile Chrome also uploaded each of the two formerly accepted examples on a different side through the actual UI, with the unchanged model and an isolated storage fixture. The opposite preview and the previous result were retained, and replacing the clipped photo allowed analysis to save again.

## Training examples for confusable wear classes

Use the existing training export and source crops to mine difficult wear examples before another training run. Reserve all validation and regression shoe groups, plus the extra crop groups from the prior comparison. Check the left and right photos and all export variants by shoe ID. Quarantine a training group if any of its image bytes match a reserved photo. In this run, a supplementary comparison of 548 training crops with 81 reserved crops using image similarity and flipped variants returned no candidate matches. It cannot rule out all alternate views of the same physical shoe.

Run both current inference scales on one source crop per training shoe side. Keep the closest visual YOLO export variant and its existing box file for training, because the export hash alone does not identify an unaugmented image. Use a hard example when the current final label conflicts with the existing label, the scales lead with different classes, or the top-two scores are within 0.15. Retakes are tracked separately from wear confusions. Controls require a correct final class and agreement with the existing label at both scales, each with a score of at least 0.50. Select at most one sample per shoe in this shortlist.

```sh
python -m pip install Pillow
PYTHONDONTWRITEBYTECODE=1 python scripts/outsole/prepare-outsole-wear-examples.py \
  --yolo "$DATASET_DIR" --crops "$CROPS_DIR" \
  --reserve "$SPLITS/regression.json" --reserve "$SPLITS/extra-crops.json" --output "$REVIEW_DIR"
node scripts/outsole/evaluate-outsole.mjs --dataset "$REVIEW_DIR/training-probe.json" \
  --benchmark-weights --trace-views > "$REVIEW_DIR/training-traces.json"
python scripts/outsole/select-outsole-wear-examples.py --inventory "$REVIEW_DIR/inventory.json" \
  --traces "$REVIEW_DIR/training-traces.json" --review "$REVIEW_DIR/review-holdback.json" \
  --output "$REVIEW_DIR/selection.json"
```

For a first shortlist, omit `--review`. Review the source, crop and trace in a private workspace. Supply photo paths and their reasons as a JSON object when holding examples back. Include both sides of a shoe when the reason affects source identity. The source photo, per-image report, original YOLO label and private review file belong outside Git.

| Existing class | Training shoe sides probed | Hard examples selected | Controls selected |
| --- | ---: | ---: | ---: |
| 과회내 | 51 | 4 | 10 |
| 과회외 | 156 | 7 | 10 |
| 판별 불가 | 159 | 4 | 10 |
| 마모 없음 | 182 | 0 | 10 |
| Total | 548 | 15 | 40 |

The shortlist contains 55 distinct shoe groups. The 15 hard examples include one inward/outward swap, two directional/indeterminate swaps, two disagreements between the scales, and ten close top-two scores. The no-wear class contributes controls. Its 118 retake outputs remain separate from wear-confusion examples. Source provenance or apparent alternate IDs led to five groups being held back for review. The original wear labels and YOLO boxes were preserved.

Use the shortlist to target sampling in the next retraining comparison while retaining the broader clean training split for coverage. Keep the existing evaluation groups sealed and compare the effect of changing sample selection with the model architecture, input settings and decision rules fixed.

## Targeted retraining with the reviewed wear examples

선별한 55장을 반영해 재학습한 후보는 과회외 정답이 4/8에서 5/8로 늘었지만 과회내는 2/10에 머물렀다. 마모 없음 5장은 두 크기 모두 해당 분류 점수가 가장 높았으나, 최소 한 크기에서 탐지 박스가 사진 경계를 넘어 재촬영으로 바뀌었다. 잘린 사진 오통과도 0/26에서 6/26으로 늘어 기존 모델을 유지했다. [비교 스크립트](../scripts/outsole/compare-outsole-weights.mjs) · [이슈 #184](https://github.com/ychanwoo/ShoePlan/issues/184) · [PR #185](https://github.com/ychanwoo/ShoePlan/pull/185)

Prepare a new local experiment from the previous group-disjoint dataset, the reviewed inventory, and the final 55-example selection. Verify that each shortlisted photo still has the original annotation and class. Use one reviewed export variant per selected side and give each of the 15 hard cases an additional training entry. Hold back all five shoe groups flagged for provenance review, including their other side. Keep all other eligible shoe sides and match the previous run's total of 704 training entries. Keep all 29 validation images and labels byte-for-byte.

| Training entries | Previous sample | Targeted sample |
| --- | ---: | ---: |
| 과회내 | 204 | 199 |
| 과회외 | 156 | 159 |
| 판별 불가 | 162 | 164 |
| 마모 없음 | 182 | 182 |

The targeted dataset has 272 shoe groups and 542 shoe sides. Counts include repeated entries. The selection, holdback, and per-class sampling all changed together. Keep the exported checkpoint, source photos, manifests, and per-image predictions outside Git.

```sh
python scripts/outsole/prepare-targeted-outsole-training.py \
  --baseline "$PREVIOUS_EXPERIMENT/dataset" --export "$YOLO_EXPORT" \
  --inventory "$INVENTORY" --selection "$FINAL_SELECTION" --output "$EXPERIMENT/dataset"
python scripts/outsole/train-outsole-candidate.py \
  --data "$EXPERIMENT/dataset/data.yaml" --checkpoint "$DATA_ROOT/best-v4.pt" \
  --output "$EXPERIMENT/candidate"
node scripts/outsole/compare-outsole-weights.mjs \
  --baseline models/best.onnx --candidate "$EXPERIMENT/candidate/candidate.onnx" \
  --yolo "$YOLO_EXPORT" --crops "$DATA_ROOT/data_crop" \
  --extra "$PREVIOUS_EXPERIMENT/dataset/extra-crops.json" --output "$EXPERIMENT/comparison"
```

Use the same four-epoch head fine-tuning recipe at 384 px, seed 42, and batch size 12. Export at 768 px. Compare the ONNX files with the current two-scale preprocessing and decision code, including the current completeness checks. Report the original crops and YOLO exports separately because they often represent the same shoe sides. The regression set was already used for diagnosis. Treat the six additional source crops as supplementary because prior exposure through the starting checkpoint is unknown.

| Matched test measure | Current model | Targeted candidate |
| --- | ---: | ---: |
| Source crops, 과회내 correct | 2/10 | 2/10 |
| Source crops, 과회외 correct | 4/8 | 5/8 |
| Source crops, 판별 불가 correct | 7/10 | 7/10 |
| Source crops, 마모 없음 correct | 5/10 | 0/10 |
| Source crops, correct overall | 18/38 | 14/38 |
| Source crops, valid photos asked to retake | 12/38 | 18/38 |
| Synthetic edge crops accepted | 0/26 | 6/26 |
| Heavily truncated crops accepted | 0/13 | 0/13 |
| Blank and catalog photos accepted | 0/10 | 0/10 |
| YOLO exports, correct overall | 22/38 | 14/38 |
| YOLO exports, valid photos asked to retake | 3/38 | 15/38 |
| Supplementary crops, correct | 2/6 | 2/6 |

On the YOLO exports, correct predictions changed from 1/10 to 2/10 for 과회내, from 6/8 to 5/8 for 과회외, remained 7/10 for 판별 불가, and fell from 8/10 to 0/10 for 마모 없음. On the original and upright inward-wear crops, the same two photos were correctly classified and the same two were mislabeled as outward wear. Across the five newly rejected no-wear source crops, no wear still had the highest detection score at both scales. The candidate predicted a toe or heel beyond the photo in at least one view on all five. The current model's boxes kept both ends inside the photo in both views and qualified for the close-up no-wear rule.

The earlier untargeted checkpoint, replayed through the same current decision code, scored 16/38 on the source crops, requested 17/38 retakes, and accepted 8/26 edge crops and 1/13 heavily truncated crops. The targeted sample recovered one inward-wear result and reduced invalid passes compared with that checkpoint, with a further loss in no-wear recall. On the validation crop replay used for diagnostics, the targeted candidate scored 12/30 versus 14/30, requested 14/30 retakes versus 8/30, and accepted 6/20 edge crops versus 5/20 for the current model.

On the source crops, both models confused inward wear with outward wear twice and never made the reverse error. Both classified three inward-wear photos as indeterminate. Outward-wear photos labeled indeterminate decreased from one to zero. Median local CPU time across eight matched two-photo pairs was 627 ms for the current model and 712 ms for the targeted candidate on source crops, and 705 ms versus 776 ms on YOLO exports. Separate diagnostics ran concurrently on the same computer, so these measurements describe the run and cannot establish a latency change.

Keep the current model. Further work should measure toe and heel localization separately from wear classification so that improving one metric does not hide a regression in the other. Keep the edge-crop and no-wear results as regression gates. Use fresh shoe groups for a deployment decision when they are available.

## Toe and heel localization replay

Replay the current model and the targeted checkpoint on the same 38 original source crops, 26 synthetic edge crops, and 13 severely truncated crops. Keep the YOLO wear labels and deployed inference code unchanged. Review both outsole ends in the photos. Seven originals have an end close to a frame edge or partly obscured, so report those separately. The sole ends remain visible in the five no-wear regressions, even where the framing is tight at the sides. The six edge regressions genuinely lose a toe or heel.

```sh
SHOEPLAN_ONNX_MODEL_PATH="$PWD/models/best.onnx" node scripts/outsole/evaluate-outsole.mjs \
  --yolo "$YOLO_EXPORT" --crops "$DATA_ROOT/data_crop" --benchmark-weights --trace-views \
  --include-truncated --include-edge-crops --review-images "$REVIEW_DIR/photos" > "$REVIEW_DIR/current.json"
SHOEPLAN_ONNX_MODEL_PATH="$EXPERIMENT/candidate/candidate.onnx" node scripts/outsole/evaluate-outsole.mjs \
  --yolo "$YOLO_EXPORT" --crops "$DATA_ROOT/data_crop" --benchmark-weights --trace-views \
  --include-truncated --include-edge-crops > "$REVIEW_DIR/candidate.json"
node scripts/outsole/summarize-outsole-localization.mjs "$REVIEW_DIR/current.json" "$REVIEW_DIR/candidate.json" \
  > "$REVIEW_DIR/localization-summary.json"
```

Create the local review directory before running the commands. The evaluator creates the photos subdirectory and writes numbered PNGs in report order. Keep photos and JSON reports outside Git. The [review fixture](../scripts/outsole/outsole-localization-review.json) records the 11 priority cases and the original photos excluded from the end-visibility comparison.

| Observation | Current | Targeted candidate |
| --- | ---: | ---: |
| Originals with confirmed visible ends, at least one raw box end outside | 3/31 | 9/31 |
| Originals with uncertain visibility, at least one raw box end outside | 2/7 | 6/7 |
| Edge crops with both raw boxes entirely inside along the crop axis | 7/26 | 4/26 |
| Edge crops with at least one scored box inside along the crop axis | 14/26 | 13/26 |
| Edge crops accepted by the full decision | 0/26 | 6/26 |
| Severely truncated crops accepted | 0/13 | 0/13 |

The raw box is the highest-scoring detection before score and class-margin filtering. The measured endpoints are the box projections along the photo's length, with a horizontal axis for the sideways original. This measures frame geometry without assuming the highest-scoring box is accurate. One original (`inside02_R`) failed photo preparation for both checkpoints and contributed no box. Scored boxes have already passed the score, class-margin and size checks. An in-frame scored box can still fail the final decision.

### Five new no-wear retakes

No wear was the highest-scoring class at both scales in all five photos for both checkpoints. The operating model used its close-up no-wear path. Each candidate had at least one out-of-frame end, and all five triggered the current cross-scale end-spill rejection.

| Photo | Candidate ends outside the frame |
| --- | --- |
| `insufficient01_L` | Toe and heel on the full-size view |
| `insufficient01_R` | Heel on the full-size view and toe on the smaller view |
| `insufficient04_L` | Toe and heel on the full-size view and toe on the smaller view |
| `insufficient05_L` | Toe on both views |
| `insufficient05_R` | Toe and heel on the full-size view and toe on the smaller view |

### Six newly accepted edge crops

| Source and cut | Candidate result | Why the existing rejection missed it |
| --- | --- | --- |
| `inside03_L`, toe | Outward wear | Both operating-model scores were below 0.30. The candidate's smaller view reached 0.39 with its box starting 7.2% below the cut edge. |
| `insufficient02_L`, toe | No wear | Both operating-model scores were below 0.30. The candidate's smaller view reached 0.33 with its box starting 3.8% below the cut edge. The full-size candidate view failed the score threshold, leaving only one scored box. |
| `neutral03_L`, heel | Indeterminate | The operating model's pixel-edge check rejected the crop. Candidate spill was only 0.030% in the full-size view, below the 0.3% two-view rejection threshold. That spill made the full-size box ineligible for the pixel-edge check. The smaller view had sufficient margin and classified the photo. |
| `outside01_L`, toe | Outward wear | Candidate full-size spill was 0.282%, just below the 0.3% threshold. The smaller view passed with a 10.8% gap below the cut edge. The operating model's smaller view failed the score threshold. |
| `outside03_L`, toe | Indeterminate | The candidate's two boxes moved inside the frame. Both passed the margin check and the final decision found a qualifying elongated box. The operating model had only one box with margin, and it required agreement from a second wide view. |
| `outside05_L`, toe | Outward wear | Both candidate boxes cleared the margin check. The operating model had a slight spill in its full-size view and only one wide view with margin. |

The six cases need a retake regardless of the chosen wear class. Three were accepted after the smaller view became eligible with a substantial gap from the cut edge. One lost the pixel-edge rejection after slight spill. Two gained enough box margin. A general reduction of the spill threshold could affect some cut photos and would also increase the risk of rejecting tightly framed complete soles.

Wear classification is a separate remaining problem. The two checkpoints both reported outward wear for the full `inside03_L` and `inside05_L` photos. The winning scored box kept both ends in frame in both cases. They also labeled both full `inside01` sides indeterminate with in-frame boxes. Use these full-photo results when measuring classification changes. Keep the current weights in production, preserve the zero false passes on the 26 edge crops, and test photo completeness separately from wear recognition before changing any inference rules.

## Offline photo completeness experiment

Hold the current ONNX weights and production decision fixed. Compare offline rules on the same source photos and generated crops. The rules read RGB pixels from the original photo, excluding model padding. The detection box chooses which strip to inspect. The pixel check does not use the wear label. At each end, look for a narrow band of background followed by contrasting outsole pixels, or a contrasting strip that continues through the edge. If reference pixels or a clear transition are missing, leave the end uncertain.

Replay three profiles. The strict profile samples the background just outside the box. The inset profile allows the sample strip to move inward across the shoe within a fixed bound when side margins are tight. The extra-scale profile makes one additional inference for eligible retakes using a view at about 72% of the original scale and applies the inset profile. In all three, recovering a retake requires evidence of background at both ends and an elongated detection with a score of at least 0.60. A scored wear disagreement or a positive clipping signal from the existing decision blocks recovery.

Run each profile in recovery-only mode and with an independent edge veto. The veto can request a retake on an already accepted photo when contrasting tread continues through a frame edge near a predicted end. Keep these two policies separate in the report. A change in photo suitability cannot establish a correct wear label, so compare all four wear classes alongside retakes and false acceptance.

```sh
for split in test tuning; do
  SHOEPLAN_ONNX_MODEL_PATH="$PWD/models/best.onnx" node scripts/outsole/evaluate-outsole.mjs \
    --yolo "$YOLO_EXPORT" --crops "$DATA_ROOT/data_crop" --split "$split" \
    --benchmark-weights --trace-views --compare-completeness \
    --include-truncated --include-edge-crops > "$REVIEW_DIR/$split.json"
done
```

Create the review directory before running the replay and keep the JSON reports outside Git. Use the source-crop regression set to check previously observed behavior. The validation shoe groups are disjoint from those cases. Neither replay estimates real-world performance on phone photos collected after the experiment.

| Regression measure | Current | Strict profile | Inset profile | Extra-scale profile |
| --- | ---: | ---: | ---: | ---: |
| Edge crops incorrectly accepted | 0/26 | 0/26 | 0/26 | 0/26 |
| Severe crops incorrectly accepted | 0/13 | 0/13 | 0/13 | 0/13 |
| Valid-photo retakes | 12/38 | 12/38 | 12/38 | 12/38 |
| 과회내 correct | 2/10 | 2/10 | 2/10 | 2/10 |
| 과회외 correct | 4/8 | 4/8 | 4/8 | 4/8 |
| 판별 불가 correct | 7/10 | 7/10 | 7/10 | 7/10 |
| 마모 없음 correct | 5/10 | 5/10 | 5/10 | 5/10 |

Recovery-only and combined modes produced the same classifications on both splits. All 77 regression decisions matched the current decision, including the score where a result was returned. Seven original photos have uncertain end visibility per the prior review. Five of these seven received retakes, and seven of the 31 originals with confirmed visible ends received retakes. None changed.

On the separate validation split of 30 photos from 16 shoe groups, the strict profile made no changes. The inset and extra-scale profiles reduced retakes from 8/30 to 6/30 by classifying `insufficient06_L` and `insufficient06_R` as outward wear. Both are labeled no wear and belong to the same shoe group. Correct results stayed at 14/30 and no-wear recall stayed at 0/8. The existing 5/20 validation edge false passes and 0/10 severe false passes were also unchanged. The lower retake count therefore reflects two additional wrong results.

Among the 12 regression retakes, the strict check could not find flank references in seven cases and had no scored detection in five. Insets supplied reference points for those seven, with no new recovery. The extra scale supplied a usable detection for two additional originals, with no new correct result. The five no-wear retakes and six edge false passes from the retired targeted checkpoint were also unchanged under all profiles. None meets the criteria for a production change. Keep the current policy. An end-visibility signal that relies less on the same wear detector's box is the next distinct approach to evaluate.

## Box-independent outsole end visibility

Use the same production ONNX weights and existing source-crop splits. The offline OpenCV check takes only the image. It normalizes portrait and landscape photos, estimates the foreground silhouette from two central oval seeds and side-background samples, and compares the resulting masks. A cut needs a foreground strip that continues through a frame edge. A visible end needs a clear background gap followed by a sufficiently wide foreground. Disagreeing masks or weak evidence produce an uncertain result. The texture variant also requires fine image contrast near a proposed cut, to test whether it can distinguish a smooth shadow from tread.

Replay two policies for each silhouette variant. A confirmed cut downgrades any wear result to a retake. An optional recovery returns a result only when both ends are visibly in frame and the existing wear scorer supplies a strong, elongated, minimally spilling detection with no scored class disagreement or positive clipping guard. The mask stage receives neither the detector's box nor its class. The replay applies the existing detector's predictions only when deciding whether to return a wear label.

```sh
for split in test tuning; do
  SHOEPLAN_ONNX_MODEL_PATH="$PWD/models/best.onnx" node scripts/outsole/evaluate-outsole.mjs \
    --yolo "$YOLO_EXPORT" --crops "$DATA_ROOT/data_crop" --split "$split" \
    --benchmark-weights --trace-views --include-truncated --include-edge-crops \
    --review-images "$REVIEW_DIR/$split-photos" > "$REVIEW_DIR/$split-current.json"
  python scripts/outsole/evaluate-box-independent-outsole-visibility.py \
    --report "$REVIEW_DIR/$split-current.json" --photos "$REVIEW_DIR/$split-photos" \
    > "$REVIEW_DIR/$split-visibility.json"
done
python -m unittest discover -s scripts/outsole -p 'test_box_independent_outsole_visibility.py'
```

Create the local review directory before running these commands. The replay requires Python with NumPy and OpenCV. This run used NumPy 2.4.6 and OpenCV 5.1.0. Review photos and per-photo reports stay outside Git. The texture variant was developed after reviewing the silhouette errors, so its result is an exploratory replay on these data.

| Source-crop regression measure | Current | Silhouette veto | Texture-confirmed veto |
| --- | ---: | ---: | ---: |
| Edge crops incorrectly accepted | 0/26 | 0/26 | 0/26 |
| Severe crops incorrectly accepted | 0/13 | 0/13 | 0/13 |
| Valid-photo retakes | 12/38 | 14/38 | 13/38 |
| 과회내 correct | 2/10 | 2/10 | 2/10 |
| 과회외 correct | 4/8 | 4/8 | 4/8 |
| 판별 불가 correct | 7/10 | 6/10 | 7/10 |
| 마모 없음 correct | 5/10 | 5/10 | 5/10 |
| Overall correct | 18/38 | 17/38 | 18/38 |

Recovery did not change either veto result on the regression split. The raw silhouette mistook a shadow below `neutral02_R` for a cut. The texture check preserved that correct result. Both variants changed `neutral04_L`, whose end visibility was previously marked uncertain, from outward wear to a retake. Another source crop with confirmed visible ends (`outside04_L`) was also flagged by both silhouettes and already received a retake. Among the 31 confirmed visible originals, the silhouette and texture variants flagged two and one respectively. Among the seven uncertain originals, both flagged three. Both methods labeled one severely truncated image as having visible ends; the independent check therefore cannot certify completeness on its own. The operating classifier still rejected all of those severe crops.

On the separate validation split, both veto variants reduced edge false acceptance from 5/20 to 2/20 across two shoe groups. They also rejected one previously correct outward-wear result, `outside09_R`, where two shoes overlap near the image edge. Retakes went from 8/30 to 9/30 and correct results from 14/30 to 13/30. Enabling recovery brought retakes to 6/30 and correct results back to 14/30. It correctly recovered one no-wear result and added two wrong outward-wear results on no-wear photos. No-wear recall there went from 0/8 to 1/8 with recovery.

On the 11 reviewed regression cases from the retired targeted checkpoint, both silhouettes remained uncertain on all five no-wear photos and detected five of the six cuts. The remaining crop, `inside03_L (end 0.8 crop)`, contains two overlapping outsoles, and neither segment produced a stable usable mask. Replaying the texture-confirmed veto on the retired checkpoint reduced its edge false passes from 6/26 to 1/26. This is a stress test on the same photos with different wear predictions.

Keep the current production policy. The independent silhouette exposed genuine cuts that a wear detector could accept. It increased retakes on the current regression set, and enabling recovery added wrong labels on validation. Use the existing full-photo inward-wear errors to test classification separately.

## Inward-wear classification on complete outsole photos

Train an offline four-class logistic classifier on regional tread descriptors. The descriptors summarize gradient direction and strength in paired side patches across three sections of the source crop. Flip one shoe side to align the patch convention, and average scores from the two 180-degree poses so that the replay does not require a manual orientation label. Balance classes and shoe groups during fitting. Keep the original YOLO labels and remove the five shoe groups previously held back for provenance review. The fit uses 539 source photos from 270 shoe groups, including 48 inward, 152 outward, 157 indeterminate, and 182 no-wear photos. The 16 validation and 21 regression shoe groups are disjoint from training and each other.

Only an already accepted outward or indeterminate result is eligible for reassignment to inward wear. The current photo preparation and suitability decision runs first. A retake stays a retake and no-wear results are outside the reassignment. Search the fixed score and margin grid on validation. Select a setting only if it improves inward recall while preserving correct counts in the other classes. Evaluate the best inward-gain setting as a diagnostic even if it fails selection. Keep the model and per-photo artifacts outside Git.

```sh
for split in tuning test; do
  SHOEPLAN_ONNX_MODEL_PATH="$PWD/models/best.onnx" node scripts/outsole/evaluate-outsole.mjs \
    --yolo "$YOLO_EXPORT" --crops "$DATA_ROOT/data_crop" --split "$split" \
    --benchmark-weights --trace-views --include-truncated --include-edge-crops \
    --review-images "$REVIEW_DIR/$split-photos" > "$REVIEW_DIR/$split-current.json"
done
python scripts/outsole/evaluate-inward-wear-classifier.py \
  --inventory "$TRAIN_INVENTORY" --holdback "$REVIEWED_SELECTION" \
  --tuning-report "$REVIEW_DIR/tuning-current.json" --tuning-photos "$REVIEW_DIR/tuning-photos" \
  --test-report "$REVIEW_DIR/test-current.json" --test-photos "$REVIEW_DIR/test-photos" \
  > "$REVIEW_DIR/comparison.json"
python -m unittest discover -s scripts/outsole -p 'test_inward_wear_classifier.py'
```

Create the local review directory before running the commands. Use the group-disjoint inventory and final reviewed selection from the earlier training example review. This replay uses OpenCV, NumPy and SciPy.

| Source-crop regression measure | Current | Diagnostic classifier |
| --- | ---: | ---: |
| 과회내 correct | 2/10 | 2/10 |
| 과회외 correct | 4/8 | 4/8 |
| 판별 불가 correct | 7/10 | 7/10 |
| 마모 없음 correct | 5/10 | 5/10 |
| 과회내 labeled 과회외 | 2 | 2 |
| 과회외 labeled 과회내 | 0 | 0 |
| 과회내 labeled 판별 불가 | 3 | 3 |
| Valid-photo retakes | 12/38 | 12/38 |
| Edge crops incorrectly accepted | 0/26 | 0/26 |
| Severely truncated crops incorrectly accepted | 0/13 | 0/13 |

No setting passed validation. The diagnostic setting used an inward score of at least 0.40 and required inward to have the highest score. On validation it corrected one inward photo (0/7 to 1/7), but sent three correct outward photos to inward (6/7 to 3/7). Overall validation accuracy fell from 14/30 to 12/30. On regression it changed one already wrong label, `neutral02_L`, from outward to inward. The regression correct count stayed at 18/38. Both split retake counts and clipped acceptance remained fixed by construction.

The four confirmed complete inward misses with an accepted label were already upright in the visual review. The pair `inside01_L` and `inside01_R` shows prominent worn regions in the forepart, yet the classifier still favored indeterminate for both. The cropped `inside03_L` retains part of the other shoe, and its experimental inward score of 0.36 did not reach the diagnostic threshold. The localized side pattern in `inside05_L` is harder to interpret because wear extends across the sole. Its original label remains in the regression set. The fifth accepted inward miss, `inside38_L`, was reported separately because the full source could not be verified and the heel is partly obscured. Swapping the side metadata experimentally changed several scores, including 0.02 to 0.77 on `inside01_L`. That sensitivity does not establish a side-label error. The 180-degree averaging gives no preference to one of the two input orientations.

Keep the current model. The regional descriptor experiment did not improve inward recognition without confusions in the opposite direction. The observed results do not support advancing a candidate to release validation.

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

## Deploy inference authentication

1. Pause automatic deployment for the Render model service **before merging**. Generate a random secret with at least 32 bytes of entropy and set the same `OUTSOLE_INFERENCE_TOKEN` on Render and in Vercel's Production environment. Keep it server-only and use the HTTPS model URL in `OUTSOLE_MODEL_API_URL`. If saving Render variables offers a choice, select **Save only**. See [Render deploy controls](https://render.com/docs/deploys) and [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables).
2. Merge and deploy **Vercel first** with the new variable in scope. The existing Render version accepts the new client's bearer header. Check that the Vercel deployment is live and a two-photo analysis completes before proceeding.
3. Manually deploy the same revision on **Render second**. The public `GET /health` should still return the model hash and `batchInputContract: "rgb-batch-v1"`. Confirm all three inference routes reject missing or invalid credentials with `401`. A valid two-photo request should save two results, and an unsuitable photo should still request a retake for that side. Verify that a busy response is retryable and the previous result remains available. Re-enable Render auto-deploy after verification.
4. If a rollback to the pre-authentication Vercel release is required, roll back Render to the prior compatible release first. The prior Render release restores unauthenticated inference temporarily. A rollback to a Vercel release that sends the matching token can keep authenticated Render in place.

The three inference endpoints share one active request per Render instance. Excess requests receive `503` with `Retry-After: 5`. A missing Render secret fails closed and the public health check remains available. For production diagnostics, filter Render logs by `outsole_inference` and Vercel function logs by `outsole_model_request`. Both events include a duration, outcome and status (the upstream status is null if the client receives no HTTP response). Count `outcome=timeout` on Vercel to measure client-side deadlines, which may expire while Render is still processing. Events omit request bodies, headers, signed storage URLs and user identifiers.
