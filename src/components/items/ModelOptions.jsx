import {
    Box,
    Checkbox,
    FormControlLabel,
    Tooltip,
    Typography,
} from "@mui/material"

const MODEL_OPTIONS = [
    {
        key: "originalTextures",
        label: "Original textures",
        tip: "Textures stay as they are in the game, instead of getting the Puzzle Maker's simple look.",
    },
    {
        key: "devTextures",
        label: "Dev textures",
        tip: "Brush faces with dev textures are part of the model. They are left out otherwise.",
    },
    {
        key: "insideOnly",
        label: "See-through from outside",
        tip: "Faces that can't be seen from inside the chamber are left out, so a wall or ceiling doesn't block the view.",
    },
    {
        key: "fullDetail",
        label: "Full-detail props",
        tip: "Props use their most detailed version.",
    },
]

/**
 * How a model is made, as checkboxes: the Model Generator's and the icon
 * maker's
 * @param {{options: Object<string, boolean>, onChange: (options: Object<string, boolean>) => void, disabled?: boolean, tips?: Object<string, string>, sx?: object}} props
 *   tips: the tips to show instead of the usual ones, by option
 */
export default function ModelOptions({
    options,
    onChange,
    disabled,
    tips,
    sx,
}) {
    return (
        <Box sx={{ display: "grid", gap: 1, justifyItems: "start", ...sx }}>
            {MODEL_OPTIONS.map(({ key, label, tip }) => (
                <Tooltip key={key} title={tips?.[key] ?? tip} describeChild>
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={!!options[key]}
                                disabled={disabled}
                                onChange={(e) =>
                                    onChange({
                                        ...options,
                                        [key]: e.target.checked,
                                    })
                                }
                                size="small"
                                sx={{ py: 0, pl: 0.5 }}
                            />
                        }
                        label={
                            <Typography variant="body2" color="text.secondary">
                                {label}
                            </Typography>
                        }
                        sx={{ m: 0, ml: -0.5 }}
                    />
                </Tooltip>
            ))}
        </Box>
    )
}
