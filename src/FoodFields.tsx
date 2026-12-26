import { NumberField } from './NumberField'
import { BASIS_LABEL, type Basis, type Nutrient, NUTRIENTS, type Nutrients, parseNumber } from './nutrition'

const FIELDS: Record<Nutrient, { label: string; unit?: string }> = {
  calories: { label: 'Calories' },
  protein: { label: 'Protein', unit: 'g' },
  fat: { label: 'Fat', unit: 'g' },
  carbs: { label: 'Carbs', unit: 'g' },
}

export interface FoodText {
  name: string
  basis: Basis
  per: Record<Nutrient, string>
}

export const toFoodText = (food?: { name: string; basis: Basis; per: Nutrients }): FoodText => ({
  name: food?.name ?? '',
  basis: food?.basis ?? 'serving',
  per: {
    calories: String(food?.per.calories ?? ''),
    protein: String(food?.per.protein ?? ''),
    fat: String(food?.per.fat ?? ''),
    carbs: String(food?.per.carbs ?? ''),
  },
})

export function readFoodText(text: FoodText) {
  const per: Nutrients = {
    calories: parseNumber(text.per.calories),
    protein: parseNumber(text.per.protein),
    fat: parseNumber(text.per.fat),
    carbs: parseNumber(text.per.carbs),
  }
  const errors: Partial<Record<Nutrient | 'name', string>> = {}
  if (!text.name.trim()) errors.name = 'Enter a name'
  for (const n of NUTRIENTS) {
    if (text.per[n].trim() && per[n] === null) errors[n] = 'Enter a number, or leave blank'
  }
  if (per.calories === null) errors.calories = 'Enter the calories'
  return { name: text.name.trim(), basis: text.basis, per, errors, ok: Object.keys(errors).length === 0 }
}

interface Props {
  text: FoodText
  onChange: (text: FoodText) => void
  showErrors: boolean
  /** Foods from a database keep the amount their values are for. */
  fixedBasis?: boolean
}

export function FoodFields({ text, onChange, showErrors, fixedBasis }: Props) {
  const errors = showErrors ? readFoodText(text).errors : {}
  return (
    <>
      <div className="field">
        <label htmlFor="food-name">Food</label>
        <input
          id="food-name"
          autoComplete="off"
          enterKeyHint="done"
          value={text.name}
          onChange={(event) => onChange({ ...text, name: event.target.value })}
          aria-invalid={errors.name ? true : undefined}
        />
        {errors.name && <p className="error">{errors.name}</p>}
      </div>
      {fixedBasis ? (
        <p className="note">Values for {BASIS_LABEL[text.basis]}</p>
      ) : (
        <fieldset>
          <legend>Nutrition values are for</legend>
          <div className="choice">
            {(['serving', '100g'] as const).map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name="basis"
                  checked={text.basis === option}
                  onChange={() => onChange({ ...text, basis: option })}
                />
                <span>{BASIS_LABEL[option]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="grid">
        {NUTRIENTS.map((n) => (
          <NumberField
            key={n}
            {...FIELDS[n]}
            value={text.per[n]}
            onChange={(value) => onChange({ ...text, per: { ...text.per, [n]: value } })}
            error={errors[n]}
          />
        ))}
      </div>
      <p className="note">Leave protein, fat or carbs blank if you don’t know them.</p>
    </>
  )
}
