import {
    Autocomplete,
    Box,
    Typography,
    TextField,
    Chip,
    Tooltip,
} from "@mui/material"
import { Error, Warning } from "@mui/icons-material"
import { useDroppable } from "@dnd-kit/core"

export function ErrorBadge({ errors = [], size = "small" }) {
    if (errors.length === 0) return null

    const errorCount = errors.filter((e) => e.type === "error").length
    const warningCount = errors.filter((e) => e.type === "warning").length

    if (errorCount === 0 && warningCount === 0) return null

    const primaryError = errorCount > 0 ? "error" : "warning"
    const primaryCount = errorCount > 0 ? errorCount : warningCount

    return (
        <Tooltip
            title={
                <Box>
                    {errorCount > 0 && (
                        <Typography variant="body2" color="error.main">
                            {errorCount} Error{errorCount !== 1 ? "s" : ""}
                        </Typography>
                    )}
                    {warningCount > 0 && (
                        <Typography variant="body2" color="warning.main">
                            {warningCount} Warning
                            {warningCount !== 1 ? "s" : ""}
                        </Typography>
                    )}
                    <Box sx={{ mt: 1 }}>
                        {errors.slice(0, 3).map((error, index) => (
                            <Typography
                                key={index}
                                variant="caption"
                                display="block">
                                • {error.message}
                            </Typography>
                        ))}
                        {errors.length > 3 && (
                            <Typography
                                variant="caption"
                                color="text.secondary">
                                ... and {errors.length - 3} more
                            </Typography>
                        )}
                    </Box>
                </Box>
            }
            arrow>
            <Chip
                icon={
                    primaryError === "error" ? (
                        <Error fontSize="small" />
                    ) : (
                        <Warning fontSize="small" />
                    )
                }
                label={primaryCount}
                size="small"
                color={primaryError}
                variant="filled"
                sx={{
                    height: 28, // Slightly smaller to match other small elements
                    fontSize: "0.7rem",
                    fontWeight: "bold",
                    minWidth: 32, // More compact width
                    "& .MuiChip-icon": {
                        fontSize: "14px", // Smaller icon
                        marginLeft: "4px",
                        marginRight: "-2px",
                    },
                    "& .MuiChip-label": {
                        px: 0.5, // Tighter padding for compact appearance
                    },
                }}
            />
        </Tooltip>
    )
}

export function DroppableZone({
    id,
    children,
    isEmpty = false,
    label = "Drop blocks here",
}) {
    const { isOver, setNodeRef } = useDroppable({
        id: id,
    })

    return (
        <Box
            ref={setNodeRef}
            sx={{
                minHeight: isEmpty ? 120 : "auto",
                border: isEmpty
                    ? "2px dashed"
                    : isOver
                      ? "2px dashed"
                      : "1px solid rgba(255, 255, 255, 0.08)", // Subtle border for non-empty zones
                borderColor: isEmpty
                    ? isOver
                        ? "#d2b019ff"
                        : "#555"
                    : isOver
                      ? "#d2b019ff"
                      : "rgba(255, 255, 255, 0.08)",
                borderRadius: 3,
                p: isEmpty ? 4 : 3, // More generous padding for better visual separation
                backgroundColor: isEmpty
                    ? isOver
                        ? "rgba(210, 176, 25, 0.1)"
                        : "rgba(42, 45, 48, 0.3)"
                    : isOver
                      ? "rgba(210, 176, 25, 0.05)"
                      : "rgba(255, 255, 255, 0.02)", // Very subtle background for non-empty
                transition: "all 0.2s ease-out",
                transform: isOver ? "scale(1.03)" : "scale(1)", // Slightly more pronounced for better feedback
                boxShadow: isOver
                    ? "0 4px 15px rgba(210, 176, 25, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)"
                    : isEmpty
                      ? "inset 0 1px 0 rgba(255, 255, 255, 0.05)"
                      : "inset 0 1px 0 rgba(255, 255, 255, 0.02)",
                "&:hover": {
                    borderColor: isEmpty
                        ? "#d2b019ff"
                        : "rgba(210, 176, 25, 0.3)",
                    backgroundColor: isEmpty
                        ? "rgba(210, 176, 25, 0.08)"
                        : "rgba(210, 176, 25, 0.02)",
                },
                // Removed circle outline - was too distracting
            }}>
            {isEmpty ? (
                <Box sx={{ textAlign: "center" }}>
                    <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ mb: 1, display: "block" }}>
                        {label}
                    </Typography>
                    <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ fontSize: "0.7rem", opacity: 0.7 }}>
                        Click "Add Block" to create new logic blocks
                    </Typography>
                </Box>
            ) : (
                <Box sx={{ "& > *": { mb: 1 }, "& > *:last-child": { mb: 0 } }}>
                    {children}
                </Box>
            )}
        </Box>
    )
}

/**
 * A fixup's name: typed, or picked from the ones the item's instances use
 * (the $names in their VMFs, formData.instanceFixups)
 */
export function FixupField({
    label,
    placeholder,
    value,
    onChange,
    fixups = [],
}) {
    return (
        <Autocomplete
            freeSolo
            openOnFocus
            options={fixups}
            value={value || null}
            inputValue={value || ""}
            onInputChange={(event, next) => onChange(next)}
            onChange={(event, picked) =>
                onChange(
                    typeof picked === "string" ? picked : (picked?.name ?? ""),
                )
            }
            getOptionLabel={(option) =>
                typeof option === "string" ? option : option.name
            }
            isOptionEqualToValue={(option, picked) =>
                option.name ===
                (typeof picked === "string" ? picked : picked?.name)
            }
            // "speed" finds $item_speed
            filterOptions={(options, { inputValue }) => {
                const typed = inputValue.replace(/^\$/, "").toLowerCase()
                return options.filter((option) =>
                    option.name.slice(1).toLowerCase().includes(typed),
                )
            }}
            renderOption={({ key, ...props }, option) => (
                <Box component="li" key={key} {...props}>
                    <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap>
                            {option.name}
                        </Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            noWrap
                            component="div">
                            In {option.files.join(", ")}
                        </Typography>
                    </Box>
                </Box>
            )}
            renderInput={(params) => (
                <TextField
                    {...params}
                    size="small"
                    label={label}
                    placeholder={placeholder}
                    helperText={
                        fixups.length === 0
                            ? "The item's instances use no fixups ($names)"
                            : undefined
                    }
                />
            )}
        />
    )
}
