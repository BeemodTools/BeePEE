import { Box, Typography, Stack } from "@mui/material"
import {
    INFINITE,
    TIMER_VALUES,
    defaultOf,
    labelsItself,
} from "../../../utils/configWidgets"
import ConfigValueField from "../../ConfigValueField"
import { fallbackOf } from "./validation"
import { FixupField } from "./parts"
import {
    ValuePreview,
    configPicker,
    ConfigWidgetFields,
    ConfigSlotFields,
} from "./configFields"

/**
 * A Get Config block: a value players set in BEE2's ItemVar menu (a widget
 * of the package's config groups, Package Config), into a fixup. A timer
 * widget's for a fixup's value, or a set timer value.
 */
function GetConfigBlock({
    block,
    onUpdateProperty,
    onUpdateBlock,
    availableVariables = [],
    formData,
}) {
    const picker = configPicker({
        block,
        onUpdateBlock,
        availableVariables,
        formData,
        // Its default: the widget's
        onPick: (picked) => ({
            default: picked ? defaultOf(picked) : (block.default ?? ""),
        }),
    })
    const { widget, timer } = picker
    const fallback = fallbackOf(block, formData)

    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                Set Fixup to a Config Value
            </Typography>

            <Stack spacing={2}>
                <ConfigWidgetFields
                    block={block}
                    picker={picker}
                    onUpdateProperty={onUpdateProperty}
                />

                <FixupField
                    label="Fixup to Set"
                    placeholder="$item_speed"
                    value={block.variable}
                    fixups={formData?.instanceFixups}
                    onChange={(value) => onUpdateProperty("variable", value)}
                />

                <ConfigSlotFields
                    block={block}
                    picker={picker}
                    onUpdateProperty={onUpdateProperty}
                />

                {fallback !== null ? (
                    // The package's own widget: its slot's default
                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5,
                        }}>
                        <Typography variant="body2" color="text.secondary">
                            Default
                        </Typography>
                        <ValuePreview widget={widget} value={fallback} />
                        <Typography variant="caption" color="text.secondary">
                            {widget.timer
                                ? `Slot ${timer === INFINITE ? "for an infinite timer" : TIMER_VALUES.includes(timer) ? timer : 3}'s default in Package Config`
                                : "Its default in Package Config"}
                        </Typography>
                    </Box>
                ) : (
                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5,
                        }}>
                        {!labelsItself(widget?.type ?? "string") && (
                            <Typography variant="body2" color="text.secondary">
                                Default
                            </Typography>
                        )}
                        <ConfigValueField
                            widget={widget ?? { type: "string" }}
                            label="Default"
                            value={block.default}
                            onChange={(value) =>
                                onUpdateProperty("default", value)
                            }
                        />
                    </Box>
                )}
            </Stack>

            <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 2 }}>
                {timer === "match"
                    ? `Players set each slot in BEE2's ItemVar menu: this is the one whose number is the fixup's value, like the item's timer. ${
                          block.infinite === INFINITE && widget?.inf
                              ? "Under 3 or over 30 (an infinite timer) gets the slot for an infinite timer"
                              : "Under 3 (an infinite timer) gets slot 3"
                      }. The default is for when BEE2 has no value.`
                    : timer
                      ? "Players set each slot in BEE2's ItemVar menu. The default is for when BEE2 has no value."
                      : "The value players set in BEE2's ItemVar menu. The default is for when BEE2 has no value."}
            </Typography>
        </Box>
    )
}

export default GetConfigBlock
