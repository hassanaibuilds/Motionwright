# Quality gate: how the checks were calibrated

Measured on 2027-01-02 on an Intel Mac. Spec 069, ADR 0035. A check may block only when it fails on a bad example, passes on good ones, and its false alarms are written here. The code side is `src/main/quality/may-block.ts`; measure again with `calibration.real.test.ts` (`MW_QUALITY_SET=<folder>`).

## Good set: 12 published videos

Only the video files exist, so checks that read the source page are "not measured" on them. The videos are not in this repo.

| Source (pinned commit)               | Files                                                                   | Licence                       |
| ------------------------------------ | ----------------------------------------------------------------------- | ----------------------------- |
| Tejashmakwana/motionmaxxing@8c8ec0f2 | `docs/media/hero.mp4`                                                   | Apache-2.0                    |
| feitangyuan/onetake@10ca725e         | `cases/onetake-launch-30s`, `pith-21s`, `infra-25s`                     | non-commercial; only measured |
| doorlessai/explainer-video@ec2b6402  | `docs/trailer/launch-trailer-16x9.mp4`                                  | MIT                           |
| win4r/video-director@4ea7a14f        | `assets/character-demo.mp4`, `assets/demo.mp4`                          | MIT                           |
| nexu-io/open-design@f7894f75         | `plugins/_official/video-templates/frame-product-promo-30s/preview.mp4` | Apache-2.0                    |
| latent-spaces/brag@51a7c5ad          | `docs/assets/brag-about-brag.mp4`, three `examples/*/brag.mp4`          | MIT                           |

**Result: 11 of 12 are not blocked.** The one that is blocked (`infra`) really flashes about 4 times in one second. That is over the WCAG 2.3.1 limit, so the block is correct and the limit stays.

## Bad set

| Example                                                         | Result                                     | Reasons                                                                                                                | Time       |
| --------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------- |
| A weak short video                                              | Not passed                                 | Font not loaded; headline in the same place in 7 of 9 scenes (78%)                                                     | 31 s       |
| A weak long video (317 s)                                       | Needs a look                               | 16.3 s still stretch; headline in the same place in 21 of 33 scenes (64%); slide-deck habits; numbers without a source | 55 s       |
| Broken pages made by us (`gate.real.test.ts`, `checks.test.ts`) | Each fails its check, the clean one passes |                                                                                                                        | 44 s for 9 |

The long stretch is longer than the 12.6 s of the first study: small moving details (under the size a viewer notices) no longer count as motion.

## Which check may block

| Check                                                | May block                             | False alarms seen on the good set                                                          |
| ---------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------ |
| Fonts, page errors, text cut off, same picture twice | yes                                   | none; measured on our own pages only                                                       |
| Size, length, frame rate; planned sound              | yes                                   | none                                                                                       |
| Blank frames                                         | yes, from 1 s; one frame needs a look | 1 film has one blank frame on purpose                                                      |
| Flashes                                              | yes                                   | none (see `infra`)                                                                         |
| Headline in the same place                           | short videos only                     | not measured: the good set has no pages. The first study saw at most 43%, the limit is 60% |
| Long still stretch                                   | no                                    | 2 of 12: 6.6 s and 24.7 s                                                                  |
| Slide-deck habits                                    | no                                    | not measured on good pages                                                                 |
| Easy to read                                         | no                                    | not measured on good pages                                                                 |
| Loudness                                             | no; corrected by itself               | 7 of 12 are outside −14 LUFS ±1 (−15 to −27)                                               |
| Numbers with a source, layout, safe area             | no                                    | advice by design                                                                           |

## What this does not prove

- 12 short promos are a small set. There are no good long explainers, so nothing generic blocks a video over 90 s.
- The page checks were never run on good pages made by others.
- "Passed" means not broken. It does not mean good.
