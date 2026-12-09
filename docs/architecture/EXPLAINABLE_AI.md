# Explainable AI (XAI) — MedAdapt AI (Phase 2)

Backend module: `backend/core/imaging_service/model/localization.py`  
Frontend component: `xraysetu/components/ui/HeatmapViewer.tsx`

> [!WARNING]
> Attribution heatmaps depict model sensitivity relative to input pixels on a `5x5` convolutional feature map (`conv2d_4`). They are **NOT** validated anatomical segmentations or lesion boundaries.

## Key Engineering Fix: Pre-Sigmoid Predicted-Class Logit Attribution

Previously, Grad-CAM computed gradients directly with respect to raw sigmoid output $p$. On high-confidence negative chest radiographs (where $\sigma(z) \approx 0.002$), $\frac{\partial p}{\partial z} = p(1 - p) \approx 0.002$ caused gradient saturation and produced all-zero maps.

Phase 2 replaces the target scalar with the signed predicted-class logit:
- $z = \log\left(\frac{\text{clip}(p)}{1 - \text{clip}(p)}\right)$
- $\text{target} = z$ if $p \ge 0.5$, else $-z$

This ensures gradients remain strong and directional for both positive and negative screening predictions. Verified on sample chest radiograph `00000001_001.png` (`rawScore = 0.002562`), cosine similarity between Grad-CAM and batched Occlusion increased from `0.0` (degenerate zero map) to `0.8451`.

## Supported Attribution Methods

| Method | Identifier | Computation Mechanism | Role in Bundle |
|---|---|---|---|
| **Grad-CAM** | `grad_cam` | Replays layers via `tf.GradientTape`, watches last 4D conv (`conv2d_4`), pools gradients globally | Primary lightweight attribution map |
| **Grad-CAM++** | `grad_cam_plus` | Higher-order pixel-wise weighting of positive ReLU gradients over activation channels | Secondary gradient attribution for comparison |
| **Occlusion Sensitivity** | `occlusion` | Vectorized sliding gray patch occlusion measured via batched model forward passes | Gradient-free perturbation reference check |
| **Integrated Gradients** | `integrated_gradients` | Vectorized path integral from black baseline to normalized tensor | Pixel-level attribution stability comparison |

## Attribution Sanity & Stability Checks (`sanityCheck`)

Every generated explanation bundle calculates:
- **`nonTrivialSignal`**: Ensures attribution activation standard deviation and dynamic range are strictly positive.
- **`top10Concentration`**: Energy fraction concentrated in the top 10% most salient pixels (observed `0.3272` on `00000001_001.png`).
- **`methodAgreementCosine`**: Cosine similarity between Grad-CAM and Occlusion attribution maps (`0.8451` on `00000001_001.png`, `0.6305` on `00000001_002.png`, `0.8031` on `00000002_000.png`, `0.493` on `00000003_000.png`).

## Frontend Visualization (`HeatmapViewer.tsx`)

- **Method Switcher**: Switch dynamically between `Grad-CAM`, `Grad-CAM++`, `Occlusion sensitivity`, and `Integrated Gradients` overlays (`artifacts` prop).
- **Side-by-Side Comparison**: Dedicated toggle comparing un-overlaid `Original scan` beside the attributed radiograph at identical zoom/contrast settings.
- **Transparency & Controls**: Independent heatmap visibility toggle, continuous opacity slider (`0%–100%`), contrast adjustment (`60%–180%`), pan/zoom, and persistent clinician annotation drawing separated from model bounding boxes.
- **Disclosures**: Displays target layer (`conv2d_4`), `modelVersion`, cross-method agreement badge, and `EXPLANATION_LIMITATIONS`.
