# Bundled Model Card

## Scope

The bundled Keras artifact is exposed as a chest-X-ray pneumonia classifier. Its returned score is an **uncalibrated model score**, not a validated probability or diagnosis.

The application must not claim that this model detects COVID-19, tuberculosis, cancer, pleural effusion, cardiomegaly, fracture, or any other condition not demonstrated by the model’s validated training and evaluation evidence.

## Preprocessing

- Input image is decoded with Pillow.
- Converted to grayscale.
- Resized to 150 x 150 pixels.
- Converted to a numeric array.
- Divided by 255.
- Binary output is compared with the declared 0.5 decision threshold.

## Provenance and lifecycle

The backend exposes a SHA-256 artifact fingerprint as the model version. Training-data provenance, training date, calibration evidence, subgroup performance, and external validation are currently unknown and must be supplied before clinical claims are made.

Model replacement requires a new artifact fingerprint, an updated preprocessing/output review, regression tests, clinical revalidation, migration documentation, and a rollback plan. Every analysis stores the model name and artifact fingerprint used at inference time.

## Known limitations

- No validated calibration claim; expected calibration error is descriptive only when computed from supplied labelled data.
- No clinical quality model.
- Localization is available only when real Grad-CAM succeeds for the artifact.
- Clinical heuristic scores are separate from the image model and are not validated probabilities.
- Clinical evaluation is unavailable without a labelled patient-level dataset.
