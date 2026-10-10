import { BlockCard } from "./card"
import { SelectField } from "./fields"
import { BlockWell } from "./wells"

/** Which of a Switch Case's matching Cases run: [method, as it shows] */
const METHODS = [
    ["first", "The first match"],
    ["last", "The last match"],
    ["random", "A random match"],
    ["all", "All matches"],
]

/** A Switch Case block: the variable it switches on, and its Cases */
function SwitchCaseBlock({
    block,
    card,
    set,
    errors,
    availableVariables = [],
    renderChildren,
}) {
    const options = availableVariables.map((v) => [
        v.fixupName,
        v.displayName || v.fixupName,
    ])
    // One the item doesn't have anymore stays shown
    if (
        block.variable &&
        !availableVariables.some((v) => v.fixupName === block.variable)
    ) {
        options.push([block.variable, block.variable])
    }
    return (
        <BlockCard
            {...card}
            fields={
                <>
                    <SelectField
                        label="Variable"
                        value={block.variable || ""}
                        options={options}
                        onChange={(value) => set("variable", value)}
                        placeholder="Pick a variable"
                        width={180}
                        error={errors.has("variable")}
                    />
                    <SelectField
                        label="Run"
                        value={block.method || "first"}
                        options={METHODS}
                        onChange={(value) => set("method", value)}
                        width={200}
                    />
                </>
            }>
            <BlockWell
                owner={block.id}
                container="cases"
                label="Cases"
                accepts="cases"
                empty="Drop Case blocks here"
                blocks={block.cases ?? []}
                renderChildren={renderChildren}
            />
        </BlockCard>
    )
}

export default SwitchCaseBlock
