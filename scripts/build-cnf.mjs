// Turns Health Canada's Canadian Nutrient File (2026) into the small file the app searches.
// 1. Download the "all files" ZIP from https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109
// 2. Unzip the CSV files into data-raw/cnf-2026/
// 3. Run: npm run build:foods
// Official values are never changed. Only the trailing zeros are dropped (12.500000 becomes 12.5).
import { readFileSync, writeFileSync } from 'node:fs'

const folder = 'data-raw/cnf-2026/'
const output = 'public/data/cnf-2026.json'

export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') cell += char
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}

function read(file) {
  const [header, ...rows] = parseCsv(readFileSync(folder + file, 'utf8').replace(/^\uFEFF/, ''))
  return rows.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i]])))
}

const CODES = { 208: 0, 203: 1, 204: 2, 205: 3 } // calories, protein, fat, carbs
const values = new Map()
for (const row of read('Nutrient_Amount.csv')) {
  const position = CODES[row.Nutrient_Code]
  if (position === undefined || row.Nutrient_Amount === '') continue
  if (!values.has(row.Food_Code)) values.set(row.Food_Code, [null, null, null, null]) // null = not known
  values.get(row.Food_Code)[position] = Number(row.Nutrient_Amount)
}

const measureNames = new Map(read('Measure_Name.csv').map((r) => [r.Measure_Code, r.Measure_Description_and_Unit_EN.trim()]))
const names = []
const nameIndex = new Map()
const portions = new Map()
for (const row of read('Measure_Weight_Conversion.csv')) {
  const name = measureNames.get(row.Measure_Code)
  const grams = Number(row.Measure_Weight_Conversion)
  // Type 6 is an everyday portion. The others are bones and peels (3) and cooking yield (9).
  if (row.Measure_Type_Code !== '6' || !name || !(grams > 0) || /^[\d.]+ ?g$/.test(name)) continue
  if (!nameIndex.has(name)) nameIndex.set(name, names.push(name) - 1)
  if (!portions.has(row.Food_Code)) portions.set(row.Food_Code, [])
  portions.get(row.Food_Code).push([nameIndex.get(name), grams])
}

const BABY_FOOD = '3'
const foods = read('Food_Name.csv').map((row) => [
  Number(row.Food_Code),
  row.Food_Description_EN.trim(),
  row.Alternate_Description_EN.trim(),
  ...(values.get(row.Food_Code) ?? [null, null, null, null]),
  portions.get(row.Food_Code) ?? [],
  row.CNF_Food_Group_Code === BABY_FOOD ? 1 : 0,
])

writeFileSync(
  output,
  JSON.stringify({
    source: 'Canadian Nutrient File, Health Canada, 2026',
    licence: 'Contains information licensed under the Open Government Licence – Canada.',
    notice: 'Not an official version. Not made in affiliation with, or endorsed by, Health Canada.',
    columns: 'code, name, other names, calories, protein g, fat g, carbs g (per 100 g), [portion, grams][], baby food',
    portions: names,
    foods,
  }),
)
console.log(`${foods.length} foods, ${names.length} portion names → ${output}`)
