import { BlockCard } from "./card"
import { FixupField, SelectField, TextInput, Word } from "./fields"

/**
 * A Math block: a fixup set to a formula of others (BEE2's Operation), the
 * fixups in it read as numbers
 */
function MathBlock({ block, card, set, errors, formData }) {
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
                    <Word>=</Word>
                    <TextInput
                        label="Formula"
                        value={block.formula}
                        onChange={(value) => set("formula", value)}
                        placeholder="$speed * 2"
                        width={200}
                        mono
                        error={errors.has("formula")}
                    />
                    <SelectField
                        label="Numbers"
                        value={block.numbers === "int" ? "int" : "float"}
                        options={[
                            ["float", "Decimal"],
                            ["int", "Whole"],
                        ]}
                        onChange={(value) => set("numbers", value)}
                        width={136}
                    />
                </>
            }
        />
    )
}

export default MathBlock
