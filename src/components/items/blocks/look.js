/**
 * How blocks look (the block editor's design): the page and card colors, and
 * the four kinds of block's. Wells (a block's containers) are cut back to the
 * page's color, so a card in one sits on the page again.
 */

export const PAGE = "#1d1e1f"
export const CARD = "#2a2d30"
export const BORDER = "#3a3a3a"
export const HOVER = "#555"
export const TEXT = "#c3c7c9"
/** Adding things, focus and drop targets */
export const GOLD = "#d2b019"
/** A well's dashes while it's empty */
export const EMPTY = "#4a4e52"
/** Captions and labels (text.secondary), and hints */
export const DIM = "rgba(255, 255, 255, 0.7)"
export const FAINT = "rgba(255, 255, 255, 0.5)"
export const MONO = "Consolas, 'Courier New', monospace"

/** A card with errors, or warnings (solid, so fields' labels can match) */
export const ERROR = {
    card: "#332b2d",
    border: "rgba(244, 67, 54, 0.55)",
    main: "#f44336",
    text: "#ff8a80",
    tint: "rgba(244, 67, 54, 0.16)",
    well: "#2a2122",
}
export const WARNING = {
    card: "#34312c",
    border: "rgba(255, 152, 0, 0.5)",
    main: "#ff9800",
    text: "#ffb74d",
    tint: "rgba(255, 152, 0, 0.16)",
}

/**
 * The kinds of block, by what they do: their color is on their type's tile
 * only. Logic holds blocks, tests go in an If's slot, actions do things, and
 * Raw VBSP is read-only.
 */
export const KINDS = {
    logic: { tile: "rgba(255, 152, 0, 0.16)", icon: "#FF9800" },
    test: { tile: "rgba(66, 165, 245, 0.16)", icon: "#42A5F5" },
    action: { tile: "rgba(156, 39, 176, 0.24)", icon: "#CE93D8" },
    raw: { tile: "rgba(96, 125, 139, 0.24)", icon: "#B0BEC5" },
}

/** Tests' blue: the and/or between them, and an If's slot */
export const TEST_BLUE = "#42A5F5"
export const SLOT_BORDER = "rgba(66, 165, 245, 0.35)"
export const SLOT_DASHES = "rgba(66, 165, 245, 0.5)"

/** A well's label (Test, Then, Cases...): uppercase, with a count */
export const WELL_LABEL = {
    display: "flex",
    gap: 1,
    pt: 0.5,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: "0.5px",
    textTransform: "uppercase",
    color: DIM,
}
