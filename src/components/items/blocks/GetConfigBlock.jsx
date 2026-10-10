import { Box, Tooltip } from "@mui/material"
import { INFINITE, defaultOf } from "../../../utils/configWidgets"
import { BlockCard } from "./card"
import { ConfigValueField, configPicker } from "./configFields"
import { ConfigValueInput, FixupField, Word } from "./fields"
import { fallbackOf } from "./validation"

/**
 * A Get Config block: a value players set in BEE2's ItemVar menu (a widget
 * of the package's config groups, Package Config), into a fixup. A timer
 * widget's for a fixup's value, or a set timer value.
 */
function GetConfigBlock({
    block,
    card,
    set,
    update,
    errors,
    availableVariables = [],
    formData,
}) {
    const picker = configPicker({
        block,
        onUpdateBlock: update,
        availableVariables,
        formData,
        // Its default: the widget's
        onPick: (picked) => ({
            default: picked ? defaultOf(picked) : (block.default ?? ""),
        }),
    })
    const { widget, timer, matchName } = picker
    // The package's own widget: its slot's default in Package Config
    const fallback = fallbackOf(block, formData)
    const caption = [
        timer === "match"
            ? `Matches ${matchName}. ${
                  block.infinite === INFINITE && widget?.inf
                      ? "Under 3 or over 30 (an infinite timer) gets the infinite timer's slot."
                      : "Under 3 gets slot 3."
              }`
            : "",
        fallback !== null
            ? "When BEE2 has no value, it's the default in Package Config."
            : "When BEE2 has no value, it's the Default.",
    ]
        .filter(Boolean)
        .join(" ")

    return (
        <BlockCard
            {...card}
            fields={
                <>
                    <ConfigValueField
                        block={block}
                        picker={picker}
                        onUpdateProperty={set}
                        width={288}
                        error={[
                            "group",
                            "widget",
                            "timer",
                            "matchVariable",
                        ].some((field) => errors.has(field))}
                        caption={caption}
                    />
                    <Word>into</Word>
                    <FixupField
                        value={block.variable}
                        fixups={formData?.instanceFixups}
                        onChange={(value) => set("variable", value)}
                        error={errors.has("variable")}
                    />
                    {fallback !== null ? (
                        <Tooltip
                            title={
                                widget.timer
                                    ? "The slot's default in Package Config"
                                    : "Its default in Package Config"
                            }>
                            <Box
                                component="span"
                                sx={{ display: "flex", maxWidth: "100%" }}>
                                <ConfigValueInput
                                    label="Default"
                                    widget={widget}
                                    value={fallback}
                                    width={80}
                                    readOnly
                                />
                            </Box>
                        </Tooltip>
                    ) : (
                        <ConfigValueInput
                            label="Default"
                            widget={widget ?? { type: "string" }}
                            value={block.default}
                            onChange={(value) => set("default", value)}
                            width={80}
                            error={errors.has("default")}
                        />
                    )}
                </>
            }
        />
    )
}

export default GetConfigBlock
