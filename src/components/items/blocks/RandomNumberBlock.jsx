import { BlockCard } from "./card"
import { FixupField, SwitchField, TextInput } from "./fields"

/**
 * A Random Number block: a fixup set to a random number from one number to
 * another (BEE2's RandomNum). Each placement of the item gets its own.
 */
function RandomNumberBlock({ block, card, set, errors, formData }) {
    return (
        <BlockCard
            {...card}
            fields={
                <>
                    <FixupField
                        value={block.variable}
                        fixups={formData?.instanceFixups}
                        onChange={(value) => set("variable", value)}
                        error={errors.has("variable")}
                    />
                    <TextInput
                        label="From"
                        type="number"
                        value={block.min ?? "0"}
                        onChange={(value) => set("min", value)}
                        width={72}
                        error={errors.has("min")}
                    />
                    <TextInput
                        label="To"
                        type="number"
                        value={block.max ?? "10"}
                        onChange={(value) => set("max", value)}
                        width={72}
                        error={errors.has("min")}
                    />
                    <SwitchField
                        label="Decimals"
                        checked={Boolean(block.decimal)}
                        onChange={(on) => set("decimal", on)}
                    />
                </>
            }
        />
    )
}

export default RandomNumberBlock
