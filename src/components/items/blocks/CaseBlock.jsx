import { BlockCard } from "./card"
import { findSwitchOf } from "./blockTree"
import { TextInput, VariableValueField } from "./fields"
import { BlockWell } from "./wells"

/**
 * A Case of a Switch Case block: the value of the Switch Case's variable it
 * matches, and its actions
 */
function CaseBlock({
    block,
    card,
    set,
    errors,
    availableVariables = [],
    formData,
    blocks,
    renderChildren,
}) {
    const variable = findSwitchOf(blocks, block.id)?.variable
    const data =
        availableVariables.find((v) => v.fixupName === variable) ||
        formData?.variables?.find?.((v) => v.fixupName === variable)
    // As the Switch Case has it at first (see getEffectiveCaseValue)
    const value =
        block.value ||
        (data?.type === "enum" && data.enumValues
            ? Object.keys(data.enumValues)[0]
            : block.value)

    return (
        <BlockCard
            {...card}
            fields={
                variable ? (
                    <VariableValueField
                        label={`${data?.displayName || variable} is`}
                        variable={data}
                        value={value}
                        onChange={(next) => set("value", next)}
                        width={180}
                        error={errors.has("value")}
                    />
                ) : (
                    <TextInput
                        label="Value"
                        value={block.value}
                        onChange={(next) => set("value", next)}
                        placeholder="Its Switch Case's variable's"
                        width={180}
                    />
                )
            }>
            <BlockWell
                owner={block.id}
                container="thenBlocks"
                label="Then"
                blocks={block.thenBlocks ?? []}
                renderChildren={renderChildren}
            />
        </BlockCard>
    )
}

export default CaseBlock
