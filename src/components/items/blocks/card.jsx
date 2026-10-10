import { Box, Button, Chip, IconButton, Paper, Tooltip } from "@mui/material"
import {
    Add,
    Block,
    ContentCopy,
    DeleteOutline,
    DragIndicator,
    ErrorOutline,
    HelpOutline,
    WarningAmber,
} from "@mui/icons-material"
import {
    BORDER,
    CARD,
    DIM,
    EMPTY,
    ERROR,
    FAINT,
    GOLD,
    HOVER,
    KINDS,
    PAGE,
    TEXT,
    WARNING,
    WELL_LABEL,
} from "./look"

/** A block's type: its icon on a tile of its kind's color */
export function TypeTile({ kind, icon: Icon, size = 24, sx }) {
    const look = KINDS[kind] ?? KINDS.action
    return (
        <Box
            sx={{
                flex: "none",
                width: size,
                height: size,
                borderRadius: "6px",
                bgcolor: look.tile,
                color: look.icon,
                display: "grid",
                placeItems: "center",
                ...sx,
            }}>
            {Icon && <Icon sx={{ fontSize: size > 24 ? 20 : 16 }} />}
        </Box>
    )
}

/** What's wrong, for a badge's tooltip: one line each */
function IssueList({ issues }) {
    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            {issues.map((issue, i) => {
                const Icon =
                    issue.type === "error" ? ErrorOutline : WarningAmber
                return (
                    <Box key={i} sx={{ display: "flex", gap: "6px" }}>
                        <Icon
                            sx={{
                                fontSize: 14,
                                mt: "1px",
                                color:
                                    issue.type === "error"
                                        ? ERROR.text
                                        : WARNING.text,
                            }}
                        />
                        {issue.message}
                    </Box>
                )
            })}
        </Box>
    )
}

/** A count of a card's errors or warnings: the list is on hover */
function IssueBadge({ type, issues }) {
    const look = type === "error" ? ERROR : WARNING
    const Icon = type === "error" ? ErrorOutline : WarningAmber
    return (
        <Tooltip title={<IssueList issues={issues} />} arrow>
            <Chip
                size="small"
                icon={<Icon />}
                label={issues.length}
                sx={{
                    flex: "none",
                    mt: 1,
                    height: 24,
                    borderRadius: "12px",
                    bgcolor: look.tint,
                    color: look.text,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "default",
                    "& .MuiChip-icon": {
                        m: 0,
                        ml: "6px",
                        fontSize: 16,
                        color: look.main,
                    },
                    "& .MuiChip-label": { pl: 0.5, pr: 1 },
                    "&:hover": { outline: `1px solid ${look.border}` },
                }}
            />
        </Tooltip>
    )
}

/** A card's errors' and warnings' badges (errors first) */
export function IssueBadges({ issues = [] }) {
    const errors = issues.filter((issue) => issue.type === "error")
    const warnings = issues.filter((issue) => issue.type === "warning")
    return (
        <>
            {errors.length > 0 && <IssueBadge type="error" issues={errors} />}
            {warnings.length > 0 && (
                <IssueBadge type="warning" issues={warnings} />
            )}
        </>
    )
}

const ACTION = {
    width: 28,
    height: 28,
    p: 0,
    borderRadius: "6px",
    color: FAINT,
    "& .MuiSvgIcon-root": { fontSize: 18 },
    "&:hover": { bgcolor: "rgba(255, 255, 255, 0.08)", color: TEXT },
}

/** A card's actions: duplicate, help (its description) and delete */
function CardActions({ help, onDuplicate, onDelete }) {
    return (
        <Box
            className="BeeCard-actions"
            sx={{ flex: "none", mt: "6px", display: "flex" }}>
            <Tooltip title="Duplicate">
                <span>
                    <IconButton
                        sx={ACTION}
                        disabled={!onDuplicate}
                        onClick={onDuplicate}>
                        <ContentCopy />
                    </IconButton>
                </span>
            </Tooltip>
            <Tooltip
                title={
                    <Box sx={{ maxWidth: 280, whiteSpace: "pre-line" }}>
                        {help}
                    </Box>
                }>
                <IconButton sx={{ ...ACTION, cursor: "help" }}>
                    <HelpOutline />
                </IconButton>
            </Tooltip>
            <Tooltip title="Delete">
                <IconButton
                    sx={{
                        ...ACTION,
                        "&:hover": {
                            bgcolor: "rgba(244, 67, 54, 0.12)",
                            color: ERROR.main,
                        },
                    }}
                    onClick={onDelete}>
                    <DeleteOutline />
                </IconButton>
            </Tooltip>
        </Box>
    )
}

/**
 * A block's card (tests' too): a header with the drag handle, its type's
 * tile, its name and fields (wrapping under it when narrow), its issues and
 * actions, and a body with its wells.
 *
 * name: its name, or a node (And's and Or's All/Any button). words: the rest
 * of its sentence ("are true"). nameWidth: the name's room when it has
 * fields, so the fields of cards in a well line up. handle: the drag
 * handle's props (dnd-kit's). placeholder: it's being dragged, so a dashed
 * outline holds its place; lifted: the copy following the cursor (its header
 * only).
 */
export function BlockCard({
    kind,
    icon,
    name,
    words,
    fields,
    nameWidth = 120,
    issues = [],
    help,
    onDuplicate,
    onDelete,
    handle,
    placeholder = false,
    lifted = false,
    cardRef,
    cardProps,
    children,
}) {
    const tint = issues.some((issue) => issue.type === "error")
        ? ERROR
        : issues.some((issue) => issue.type === "warning")
          ? WARNING
          : null
    const titled = typeof name === "string"

    return (
        <Paper
            ref={cardRef}
            variant="outlined"
            className="BeeCard"
            {...cardProps}
            sx={{
                flex: "none",
                minWidth: 0,
                bgcolor: tint?.card ?? CARD,
                borderColor: tint?.border ?? BORDER,
                borderRadius: "8px",
                ...(placeholder && {
                    bgcolor: "transparent",
                    border: "1px dashed rgba(255, 255, 255, 0.2)",
                    "& > *": { visibility: "hidden" },
                }),
                ...(lifted && {
                    borderColor: tint?.border ?? HOVER,
                    boxShadow: "0 12px 32px rgba(0, 0, 0, 0.6)",
                    cursor: "grabbing",
                }),
                // The innermost card under the cursor brightens
                "&:hover:not(:has(.BeeCard:hover))": {
                    ...(!tint && !placeholder && { borderColor: HOVER }),
                    "& > .BeeCard-header > .BeeCard-handle": { color: DIM },
                    "& > .BeeCard-header > .BeeCard-actions .MuiIconButton-root":
                        { color: TEXT },
                },
            }}>
            <Box
                className="BeeCard-header"
                sx={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 1,
                    p: 1,
                }}>
                <Box
                    className="BeeCard-handle"
                    {...handle}
                    sx={{
                        flex: "none",
                        mt: "11px",
                        display: "flex",
                        color: lifted ? TEXT : "rgba(255, 255, 255, 0.3)",
                        cursor: lifted ? "grabbing" : "grab",
                        touchAction: "none",
                        borderRadius: "4px",
                        "&:focus-visible": { outline: `2px solid ${GOLD}` },
                    }}>
                    <DragIndicator sx={{ fontSize: 18 }} />
                </Box>
                <TypeTile kind={kind} icon={icon} sx={{ mt: 1 }} />
                {titled ? (
                    <Box
                        sx={{
                            flex: fields || words ? "none" : 1,
                            minWidth: fields ? nameWidth : undefined,
                            lineHeight: "40px",
                            fontSize: 14,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                        }}>
                        {name}
                    </Box>
                ) : (
                    name
                )}
                {words && (
                    <Box
                        sx={{
                            flex: fields ? "none" : 1,
                            lineHeight: "40px",
                            fontSize: 14,
                            color: DIM,
                        }}>
                        {words}
                    </Box>
                )}
                {fields && (
                    <Box
                        sx={{
                            flex: 1,
                            minWidth: 0,
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: "16px 8px",
                            // Room for the fields' labels when they wrap
                            minHeight: 40,
                        }}>
                        {fields}
                    </Box>
                )}
                {!titled && !words && !fields && <Box sx={{ flex: 1 }} />}
                <IssueBadges issues={issues} />
                {!lifted && (
                    <CardActions
                        help={help}
                        onDuplicate={onDuplicate}
                        onDelete={onDelete}
                    />
                )}
            </Box>
            {children && !lifted && (
                <Box
                    sx={{
                        px: 1,
                        pb: 1,
                        display: "flex",
                        flexDirection: "column",
                        gap: 1,
                    }}>
                    {children}
                </Box>
            )}
        </Paper>
    )
}

/** A well's label: what it holds, and how many */
export function WellLabel({ label, count, sx }) {
    return (
        <Box sx={{ ...WELL_LABEL, ...sx }}>
            {label}
            {count !== undefined && (
                <Box component="span" sx={{ fontWeight: 400, color: FAINT }}>
                    {count}
                </Box>
            )}
        </Box>
    )
}

/** Where a dragged card will land: a gold line, with a dot at its start */
export function InsertionLine({ top, inset = 8 }) {
    return (
        <Box
            sx={{
                position: "absolute",
                top,
                left: inset,
                right: inset,
                height: 2,
                bgcolor: GOLD,
                borderRadius: "1px",
                pointerEvents: "none",
                zIndex: 2,
                "&::before": {
                    content: '""',
                    position: "absolute",
                    left: -4,
                    top: -3,
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    bgcolor: GOLD,
                },
            }}
        />
    )
}

/**
 * A well's look while something's dragged: over it (gold), or not taking it
 * (red dashes)
 */
export const wellLook = ({ over, rejected }) =>
    rejected
        ? { border: `1px dashed ${ERROR.main}`, bgcolor: ERROR.well }
        : over
          ? { border: "1px solid rgba(210, 176, 25, 0.6)" }
          : { border: "1px solid transparent" }

/**
 * An empty well: one line, saying what goes in it. Dragged over, it says
 * where the card goes (gold), or why it can't (red).
 */
export function EmptyZone({ text, over, overText, rejected }) {
    return (
        <Box
            sx={{
                minHeight: 40,
                boxSizing: "border-box",
                px: 1,
                border: "1px dashed",
                borderColor: EMPTY,
                borderRadius: "6px",
                bgcolor: PAGE,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.5,
                fontSize: 12,
                textAlign: "center",
                color: FAINT,
                ...(over && {
                    border: `1px solid ${GOLD}`,
                    bgcolor: "#2a2715",
                    color: GOLD,
                }),
                ...(rejected && {
                    border: `1px dashed ${ERROR.main}`,
                    bgcolor: ERROR.well,
                    color: ERROR.text,
                }),
            }}>
            {rejected ? (
                <>
                    <Block sx={{ fontSize: 16 }} />
                    {rejected}
                </>
            ) : over ? (
                <>
                    <Add sx={{ fontSize: 16 }} />
                    {overText}
                </>
            ) : (
                text
            )}
        </Box>
    )
}

/** Why a filled well won't take what's dragged over it */
export function RejectedReason({ reason }) {
    return (
        <Box
            sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.5,
                fontSize: 12,
                color: ERROR.text,
            }}>
            <Block sx={{ fontSize: 16 }} />
            {reason}
        </Box>
    )
}

/** A gold text button adding something: Add Test, Add Option */
export function AddButton({ children, onClick, sx, startIcon }) {
    return (
        <Button
            size="small"
            onClick={onClick}
            startIcon={startIcon ?? <Add />}
            sx={{
                alignSelf: "flex-start",
                height: 32,
                px: 1,
                minWidth: 0,
                borderRadius: "6px",
                color: GOLD,
                fontSize: 14,
                fontWeight: 500,
                "& .MuiButton-startIcon": { mr: 0.5, ml: 0 },
                "& .MuiButton-startIcon .MuiSvgIcon-root": { fontSize: 18 },
                "&:hover": { bgcolor: "rgba(210, 176, 25, 0.08)" },
                ...sx,
            }}>
            {children}
        </Button>
    )
}
