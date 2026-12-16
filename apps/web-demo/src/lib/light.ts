/**
 * Mean frame luma (BT.601, 0..255) below which the pre-check says the room
 * is dark (MS-4). Rule written before measuring (docs/DESIGN.md §4): the
 * midpoint of p90 luma of the `dark` replay clips and p10 luma of the clean
 * ones, measured in the browser by the page's own `sampleLuma`. R12 CI
 * (Device run 49908434142, 76 clean + 76 dark clips): dark p90 31.12, clean
 * p10 88.33, midpoint 59.725 → 60 (docs/rounds/R12.md, "Ngưỡng ánh sáng").
 * The page shipped 60 as a placeholder before this run; the measurement
 * landed on the same integer.
 */
export const LUMA_MIN = 60;
