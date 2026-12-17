# data/rehearsal

Rehearsal of the holdout meter (`.github/workflows/holdout.yml`, R14 part C).
Same layout as a sealed holdout branch, built from six **dev** clips and their
existing dev labels under new ids (`<dev id>-rehearsal`):

- `tools/fixtures/manifest.holdout-v3.yaml`
- `holdout/v3/labels/<exercise>/<id>.labels.json`

The meter's results on this branch must equal the dev numbers of the same clips.
