import { BlockCard } from "./card"
import { FixupField, TextInput } from "./fields"

/** A Change Fixup block: a fixup, and the value it's set to */
function SetInstVarBlock({ block, card, set, errors, formData }) {
    return (
        <BlockCard
            {...card}
            fields={
                <>
                    <FixupField
                        label="Variable"
                        value={block.variable}
                        fixups={formData?.instanceFixups}
                        onChange={(value) => set("variable", value)}
                        width={160}
                        error={errors.has("variable")}
                    />
                    <TextInput
                        label="New value"
                        value={block.newValue}
                        onChange={(value) => set("newValue", value)}
                        width={120}
                    />
                </>
            }
        />
    )
}

export default SetInstVarBlock
