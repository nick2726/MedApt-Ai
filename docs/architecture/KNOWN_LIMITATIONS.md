# MedAdapt AI — Known Limitations & Scope Boundaries

1. **Not a Medical Device / No Regulatory Clearance**: MedAdapt AI is an unvalidated research and hackathon prototype (`clinical_validation_status: unvalidated_research_prototype`). It does NOT hold FDA, CE, CDSCO, HIPAA, GDPR, or DPDP certification.
2. **Uncalibrated Model & Limited Pathology Scope**: Bundled model (`bundled-pneumonia-cnn-v1`) evaluates binary pneumonia signal only at `150x150` grayscale resolution; scores are uncalibrated raw sigmoids and cannot detect pneumothorax, effusion, TB, nodules, fractures, or COVID-19.
3. **Held-Out Clinical Validation Pending**: No bundled labelled patient-level clinical test set exists in the repository; `AUROC`/`sensitivity`/`specificity` remain `unavailable` until an authorized researcher supplies a labelled CSV via `POST /api/evaluation/run`.
4. **Prospective Human-AI Reader Study Pending**: The 4-condition crossover engine (`/dashboard/evaluation-study`) is verified in tests, but real clinician sensitivity/specificity/time-savings outcomes await enrolled clinical participants.
5. **Domain Screening Boundaries**: `ScanQualityGuardian` uses deterministic signal heuristics and excludes RGB/corrupted/clipped scans, but cannot reliably detect monochrome non-chest radiographs (e.g., limb or spine X-rays).
6. **XAI Spatial Resolution**: Grad-CAM operates on low-resolution convolutional feature maps and represents model pixel sensitivity—never validated anatomical lesion segmentation.
7. **External Optional Integrations Disabled Offline**: Google OAuth, Whisper/Deepgram/Gemini STT, and Gemini LLM synthesis require external credentials; offline mode uses deterministic grounded fallback.
8. **Simulated Cost & Scalability Projections**: Daily workload estimates (`100` / `1,000` / `10,000` scans) are mathematical projections from local CPU timings and have NOT been load-tested at scale.
