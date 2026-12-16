/**
 * Mean frame luma (BT.601, 0..255) below which the pre-check says the room
 * is dark (MS-4). Derived in R12 from the R11 clean and `dark` versions of
 * the core replay clips, measured in the browser by the same function the
 * page uses (docs/rounds/R12.md, "Ngưỡng ánh sáng").
 */
export const LUMA_MIN = 60;
