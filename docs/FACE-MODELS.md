# Face recognition models for door access control (research, 2026-12-25)

## 1. Bottom line

- Most accurate in this test: **AdaFace IR101 (WebFace12M)**. Best value: **InsightFace w600k_r50 (buffalo_l)**, within noise of it on clean faces and 2/3 the size. **Both are non-commercial only** without a paid licence.
- Safe for commercial use: **no downloadable open model tested beats the current SFace** and has a clean licence. Keep SFace, enrol 3-5 images per person, raise the threshold. For better accuracy, buy a licence (InsightFace, or MSU for AdaFace).
- **The current threshold 0.363 is too loose for a door**: it corresponds to about 1.3e-3 false accepts per comparison on LFW. Against 100 enrolled people that is roughly 1 stranger in 9 accepted (union bound, indicative only).

## 2. Licences (weights, not code)

| Model | Weight terms stated by publisher | Training data | Commercial? |
|---|---|---|---|
| InsightFace buffalo_l (w600k_r50), antelopev2 (glintr100) | "non-commercial research purposes only"; commercial licence via recognition-oss-pack@insightface.ai | WebFace600K / Glint360K | No (licence purchasable) |
| AdaFace / CVLFace | "free to use for non-commercial research. Commercial use ... requires a license from Michigan State University" (msut@msu.edu). CVLFace cards say "follow the license of the training dataset" | WebFace4M/12M | No (licence purchasable) |
| LVFace T/S/B/L (ByteDance) | HF tag `mit`, but the card's License section says the models are "for non-commercial research purposes only" | Glint360K | No |
| EdgeFace (Idiap) | Idiap HF cards: CC BY-NC-SA 4.0 (GitHub code is BSD-3) | WebFace260M subsets | No |
| TopoFR, TransFace | Not downloaded or checked in depth (pickle checkpoints; trained on the same research-only sets) | MS1MV2 / Glint360K | Treat as No |
| AuraFace v1 (fal) | Apache-2.0 tag | Undisclosed "commercial" data; many unanswered provenance questions on HF (discussions 8, 15-19) | Licence says yes; provenance unconfirmed |
| HyperFace IR50 (Idiap) | MIT tag on weights | Synthetic, but generated with a pretrained FR model and StyleGAN; the Zenodo dataset record is CC BY-NC-SA 4.0 | Unclear |
| SFace 2021dec (current) | Apache-2.0 (OpenCV Zoo directory) | Not mapped to the weight (candidates CASIA-WebFace, VGGFace2, MS1MV2); opencv_zoo issue #313 asks, no maintainer answer | Usable per licence; provenance caveat |

Newer than these: the IJCB-AFMFR 2026 competition (CLIP ViT-L adapted on synthetic data) published no weights. I found no newer downloadable model; the search was not exhaustive.

Sources: https://github.com/deepinsight/insightface , https://github.com/mk-minchul/AdaFace/blob/master/LICENSE , https://huggingface.co/bytedance-research/LVFace , https://huggingface.co/Idiap/EdgeFace-Base , https://huggingface.co/fal/AuraFace-v1 , https://huggingface.co/Idiap/HyperFace-50k-StyleGAN , https://zenodo.org/record/15087238 , https://github.com/opencv/opencv_zoo/issues/313 , https://yakhyo.github.io/uniface/license-attribution.html

## 3. Accuracy

Method: YuNet 2023 detection, 5-point Umeyama alignment to the ArcFace 112x112 template. LFW all-pairs (242k genuine pairs, identity-balanced; 87M impostor pairs), 38 mislabelled identity pairs removed. Degraded probe (1680 identities) against clean gallery: low light (gamma 2, 30% brightness, noise), 13 px motion blur, small face (about 40 px, JPEG 75). CFP frontal-profile: all 2000 x 5000 pairs. Detection failures: LFW 0/13233, CFP profile 24/2000.

TAR (%) at FAR=1e-4; cosine threshold in brackets.

| Model | LFW clean | low light | blur | small | CFP frontal-profile |
|---|---|---|---|---|---|
| AdaFace IR101 | 99.42 (0.263) | 99.00 | 97.94 | 99.34 | 94.15 |
| w600k_r50 | 99.51 (0.269) | 98.86 | 95.97 | 99.28 | 92.84 |
| antelopev2 R100 * | 99.42 (0.290) | 98.83 | 96.88 | 99.37 | 93.61 |
| LVFace-B | 99.43 (0.206) | 98.76 | 98.07 | 99.35 | 92.93 |
| LVFace-S * | 99.36 (0.199) | 97.65 | 96.73 | 99.10 | 90.48 |
| EdgeFace-Base | 99.39 (0.294) | 97.98 | 94.90 | 99.22 | 88.99 |
| AdaFace IR50 * | 99.37 (0.287) | 98.29 | 94.33 | 99.21 | 89.70 |
| LVFace-T | 99.32 (0.246) | 96.70 | 92.06 | 99.01 | 84.42 |
| EdgeFace-XS * | 98.64 (0.392) | 93.00 | 82.55 | 97.29 | 67.02 |
| **SFace (current)** | 97.06 (0.428) | 88.71 | 75.69 | 94.73 | 63.29 |
| AuraFace R100 | 95.88 (0.362) | 80.05 | 54.86 | 90.96 | 53.18 |
| HyperFace IR50 * | 90.54 (0.387) | 72.98 | 0.0 | 84.15 | 40.44 |

\* first-run numbers, before label cleaning (at 1e-4 cleaning changes results by about 0.1 point or less). Each degraded threshold is its own FAR=1e-4 point.

Statistical limits: LFW and CFP are celebrity web photos, not a door camera; pairs share identities so they are not independent; LFW is near saturation, so differences under about 0.5 point between the top models mean nothing. The blur and low-light columns are synthetic. No demographic breakdown was measured.

## 4. Enrolment with several images (measured, 256 identities, 5 random draws)

Score = cosine to the L2-normalised mean of k enrolled embeddings. TAR % at FAR=1e-4 (clean / low light / blur / small):

| Model | k=1 | k=3 | k=5 |
|---|---|---|---|
| SFace | 97.4 / 90.0 / 73.8 / 94.1 | 99.7 / 96.1 / 84.6 / 98.2 | 99.7 / 96.3 / 88.4 / 98.8 |
| w600k_r50 | 99.9 / 99.5 / 95.9 / 99.4 | 100 / 99.6 / 97.8 / 99.6 | 100 / 99.6 / 98.3 / 99.6 |
| AdaFace IR101 | 99.9 / 99.5 / 98.0 / 99.5 | 100 / 99.6 / 99.2 / 99.6 | 100 / 99.6 / 99.5 / 99.6 |

The mean template was as good as or better than "max over templates". Most of the gain comes by k=3. For video enrolment: take 5-10 sharp frames at varied head angles and average them; 50 near-identical frames add little (that last point is reasoning, not measured).

## 5. Thresholds for the door

FAR per door attempt is roughly (number of enrolled people) x (pairwise FAR), so aim for pairwise FAR near 1e-5 or lower.

| Model (mean of 3-5 images) | Recommended cosine threshold | Measured pairwise FAR (clean) | TAR clean / low light / blur (k=3) |
|---|---|---|---|
| SFace (commercial choice) | **0.50** | 2e-5 to 3e-5 | 98.8 / 89.4 / 65.1 |
| SFace, if too many rejections | 0.45 | 1e-4 | 99.7 / 94.5 / 80.3 |
| w600k_r50 | **0.40** | about 3e-6 | 99.8 / 99.2 / 87.0 |
| AdaFace IR101 | **0.40** | about 3e-6 | 99.9 / 99.3 / 92.0 |

For the other models: antelopev2 0.40 (first run), EdgeFace-Base 0.40, AuraFace 0.45.

**LVFace is not recommended for a door despite its blur score:** it has a heavy impostor tail. LVFace-B pairwise FAR stays near 1e-5 from 0.30 to 0.40 (w600k/AdaFace fall below 1e-6), and with 3-5 image templates its FAR=1e-5 threshold jumps to 0.57-0.59. LVFace-T behaves the same way.
Also advisable: require a margin between the best and second-best person, and agreement over several consecutive frames (not measured here).

## 6. Detector and anti-spoofing

- Detector: keep **YuNet** (MIT). SCRFD weights from InsightFace are non-commercial, and YuNet missed nothing on LFW. Both families are trained on WIDER FACE, which has research terms.
- Liveness: keep **MiniFASNet** (Apache-2.0 repo). I found no open passive model that is both better and clearly licensed: facenox/face-antispoof-onnx is validated on CelebA-Spoof (non-commercial dataset), Netra-FAS states no licence. None is ISO/IEC 30107-3 certified. For a real door add a second factor (PIN, card, phone) or a depth/IR camera.

## 7. Files, checksums, preprocessing

Input is 1x3x112x112 float32 for all; "norm" = (x-127.5)/127.5. Embeddings must be L2-normalised.

| File | Bytes | SHA-256 | Channels | Dim |
|---|---|---|---|---|
| sface.onnx | 38696353 | 0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79 | RGB, raw 0-255 (normalisation inside graph) | 128 |
| adaface_ir101.onnx | 260704652 | f2eb07d03de0af560a82e1214df799fec5e09375d43521e2868f9dc387e5a43e | BGR, norm | 512 |
| adaface_ir50.onnx | 174396180 | 9c0ae385d7362323c92d218de598d32e52a9130b78faac6a8a924091aca62c0b | BGR, norm | 512 |
| w600k_r50.onnx | 174383860 | 4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43 | RGB, norm | 512 |
| antelopev2 glintr100.onnx | 260665334 | 4ab1d6435d639628a6f3e5008dd4f929edf4c4124b1a7169e1048f9fef534cdf | RGB, norm | 512 |
| auraface glintr100.onnx | 260694151 | a7933ea5330113b01c9b60351d8f4c33003f145d8470ac5f0e52ee2effe25c60 | RGB, norm | 512 |
| lvface_t.onnx | 76653813 | bf8da0e1e93c432d9a1d874a9ba0990f5859f970e8864b3990f2f33d11f9cdb3 | RGB, norm | 512 |
| lvface_s.onnx | 304196926 | cd09f27c82ce0a3633fb8b1966d779a7171b23aa4f14ca0de6edf9677573d119 | RGB, norm | 512 |
| lvface_b.onnx | 455533594 | 9d834ed8e927fd35b9123b2bf97c40aad05785b1f9ecfb1c4c1f6242d38d1382 | RGB, norm | 512 |
| edgeface_base.onnx | 73084333 | b56942f072c67385f44734b9458b0ccc4a2226888a113f77e0c802ad0c77b4c3 | RGB, norm | 512 |
| edgeface_xs.onnx | 7277264 | 9206e2eb13a2761d7b5b76e13016d4b9acd3fa3535a9a09939f3adacd139a5ff | RGB, norm | 512 |
| hyperface_ir50.onnx | 174383158 | 78622392cbc9abf11f0eadb4f7982793329482574f0b616017ef50ade1b7ed59 | **RGB** (the repackager's README says BGR; BGR collapses accuracy) | 512 |
| yunet.onnx | 232589 | 8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4 | BGR | - |

URLs:
- SFace, YuNet: https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/ (face_recognition_sface/face_recognition_sface_2021dec.onnx, face_detection_yunet/face_detection_yunet_2023mar.onnx)
- buffalo_l: https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip (288621354 B, sha256 80ffe37d8a5940d59a7384c201a2a38d4741f2f3c51eef46ebb28218a7b0ca2f)
- antelopev2: same release, antelopev2.zip (360662982 B, sha256 8e182f14fc6e80b3bfa375b33eb6cff7ee05d8ef7633e738d1c89021dcf0c5c5)
- AdaFace ONNX (third-party export by yakhyo): https://github.com/yakhyo/adaface-onnx/releases/download/weights/adaface_ir_101.onnx and adaface_ir_50.onnx
- AuraFace: https://huggingface.co/fal/AuraFace-v1/resolve/main/glintr100.onnx
- LVFace: https://huggingface.co/bytedance-research/LVFace/resolve/main/LVFace-B_Glint360K/LVFace-B_Glint360K.onnx (same pattern for T, S)
- EdgeFace (yakhyo export): https://github.com/yakhyo/edgeface-onnx/releases/download/weights/edgeface_base.onnx , edgeface_xs_gamma_06.onnx
- HyperFace (yakhyo export): https://github.com/yakhyo/hyperface-onnx/releases/download/weights/hyperface_ir_50.onnx

## 8. Integration notes for this project (read before swapping the model)

1. `ai/app/engines.py` `FaceEmbedder` uses `cv2.FaceRecognizerSF`, which feeds raw 0-255 pixels. An ArcFace-family model uploaded as `face_embed` passes `validate.py` (it only checks the [1,3,112,112] shape) but **gets the wrong normalisation and produces bad embeddings**. A per-model ONNX Runtime wrapper (channel order + norm) is needed.
2. `FACE_MATCH_THRESHOLD` is one global value (default 0.363 in `src/lib/face-match.ts`, `.env.example`, `docker-compose.yml`). It should be per model.
3. Changing model means every face must be re-enrolled. `FaceSample.embedding` is an unsized vector filtered by `modelId`, so 512-d needs no schema change.
4. Matching today takes the nearest single sample (max). Averaging per person is measured above to be at least as good.
5. Vercel: about 90 MB headroom (about 127 MB if SFace is removed). w600k_r50 (174 MB) and AdaFace IR101 (249 MB) do not fit in the bundle; LVFace-T (73 MB) and EdgeFace-Base (70 MB) do, but neither is commercial-safe.

## 9. Latency and memory

onnxruntime 1.32.0 CPU, native macOS on Apple M4, one face, median of 40 runs, light background load. **Not measured in Docker** (not running) or on Vercel; expect slower there.

| Model | File MB | 4 threads ms | 2 threads ms | Added peak RAM MB |
|---|---|---|---|---|
| SFace | 37 | 4.6 | 5.2 | ~115 |
| EdgeFace-Base | 70 | 5.0 | 6.8 | ~125 |
| LVFace-T | 73 | 5.2 | 8.6 | ~210 |
| w600k_r50 | 166 | 27 | 39 | ~315 |
| LVFace-B | 434 | 31 | 42 | ~1000 |
| AdaFace IR101 | 249 | 45 | 76 | ~410 |
| AuraFace R100 (antelopev2 is the same size class) | 249 | 51 | 72 | ~400 |

## 10. Not verified

- Legal conclusions: this is a reading of published terms, not legal advice.
- Third-party ONNX exports (AdaFace, EdgeFace, HyperFace) were not compared numerically with the original PyTorch weights.
- No test on real door-camera footage, on the owner's users, on spoof attacks, or across demographic groups.
- Docker latency (Docker not running) and Vercel latency.
